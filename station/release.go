package main

import (
	"bytes"
	"crypto/sha256"
	"net/http"
	"time"
)

const releaseWindow = 2 * time.Minute
const dispatchWindow = 15 * time.Second

// Only the mode and deadline are visible to both clients. The customer
// challenge and the approving tab's one-use grant are issued separately.
type releaseInfo struct {
	Mode             string `json:"mode"`
	Until            int64  `json:"until"`
	deadline         time.Time
	challenge, grant string
	plan             Plan
	pixels           [32]byte
}
type releaseConfirmer interface {
	ConfirmRelease(Printer, Plan, string) bool
}

func (o *order) releaseActive() bool {
	return o != nil && o.Release != nil && (o.State == "held" || o.State == "requested")
}
func (o *order) unhold(reason string) {
	if !o.releaseActive() {
		return
	}
	o.Release = nil
	o.State = "queued"
	o.Reason = reason
}
func (s *Station) paperHeld() bool {
	for _, o := range s.counter.orders {
		if o.releaseActive() && o.Release.Mode == "paper" {
			return true
		}
	}
	return false
}
func (s *Station) releaseLimit(o *order) time.Time {
	end := s.now().Add(releaseWindow)
	if o.expires.Before(end) {
		end = o.expires
	}
	if o.Phone {
		if s.phone == nil || !same(o.guest, s.phone.key) {
			return time.Time{}
		}
		if s.phone.expires.Before(end) {
			end = s.phone.expires
		}
	}
	return end
}
func (s *Station) hold(o *order, p Plan, paper bool) bool {
	if o == nil || o.Pass || o.State != "queued" {
		return false
	}
	end := s.releaseLimit(o)
	if !s.now().Before(end) {
		return false
	}
	slot := &releaseInfo{Mode: "practice", Until: end.UnixMilli(), deadline: end, challenge: nonce()}
	if paper {
		if s.paperHeld() || !p.valid() || p.ID == "" || !o.matches(p, o.pixels) {
			return false
		}
		slot.Mode = "paper"
		slot.plan = p
		slot.pixels = sha256.Sum256(o.pixels)
		slot.grant = nonce()
	}
	o.State = "held"
	o.Release = slot
	o.Reason = ""
	return true
}
func (s *Station) authorize(w http.ResponseWriter, o *order, d Printer, p Plan) {
	confirmer, ok := s.OS.(releaseConfirmer)
	if !ok || o == nil || o.Pass || o.State != "queued" || s.paperHeld() || !s.now().Before(s.releaseLimit(o)) {
		fail(w, 409, "releaseUnavailable")
		return
	}
	if !confirmer.ConfirmRelease(d, p, o.ID) {
		fail(w, 409, "cancelled")
		return
	}
	if _, status := s.check(p); status != "ready" {
		fail(w, 409, status)
		return
	}
	if !s.hold(o, p, true) {
		fail(w, 409, "releaseUnavailable")
		return
	}
	reply(w, 200, map[string]any{"status": "held", "order": o, "grant": o.Release.grant, "clock": s.now().UnixMilli()})
}

// Asking for release from the customer interface never invokes the driver.
// A practice request finishes here. A physical request must still come
// back through the original operator tab with its separate grant.
func (s *Station) requestRelease(o *order, challenge string) bool {
	if !o.releaseActive() || o.State != "held" || !same(o.Release.challenge, challenge) {
		return false
	}
	now := s.now()
	if !now.Before(o.Release.deadline) {
		o.unhold("releaseExpired")
		return false
	}
	o.Release.challenge = ""
	if o.Release.Mode == "practice" {
		o.finish("simulated", now)
		return true
	}
	o.State = "requested"
	if cutoff := now.Add(dispatchWindow); cutoff.Before(o.Release.deadline) {
		o.Release.deadline = cutoff
		o.Release.Until = cutoff.UnixMilli()
	}
	return true
}
func (s *Station) dispatch(w http.ResponseWriter, r *http.Request) {
	o := s.findOrder(r.Header.Get("X-PayNPrint-Order"))
	if !o.releaseActive() || o.State != "requested" || o.Release.Mode != "paper" || !same(o.Release.grant, r.Header.Get("X-PayNPrint-Grant")) {
		fail(w, 409, "changed")
		return
	}
	slot := o.Release
	p := slot.plan
	if !p.valid() || o.Pages != p.Pages || o.Copies != p.Copies || o.Color != p.Color || o.Duplex != p.Duplex || len(o.pixels) != p.byteCount() || sha256.Sum256(o.pixels) != slot.pixels {
		o.unhold("releaseBlocked")
		fail(w, 409, "changed")
		return
	}
	d, status := s.check(p)
	if status != "ready" {
		o.unhold("releaseBlocked")
		fail(w, 409, status)
		return
	}
	if !s.now().Before(slot.deadline) || !s.now().Before(s.releaseLimit(o)) {
		o.unhold("releaseExpired")
		fail(w, 409, "expired")
		return
	}
	// Consume the grant and move to review before Windows gets the job.
	// A timeout, driver failure or disconnected browser never schedules a retry.
	data := bytes.Clone(o.pixels)
	defer clear(data)
	o.finish("review", s.now())
	title := spoolTitle()
	job, err := s.OS.Print(d, p, data, title)
	if err != nil || job <= 0 {
		fail(w, 500, "review")
		return
	}
	o.Job = job
	o.Queue = s.observe(d, job, title)
	o.finish("submitted", s.now())
	reply(w, 200, map[string]any{"status": "submitted", "job": job, "sheets": p.sheets(), "order": o})
}
