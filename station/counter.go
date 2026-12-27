package main

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Counter state is process-local. All accesses use the station lock, including
// the native dialog and submission. A cancelled job cannot race a print.
type order struct {
	progress             *stationProgress
	Color                bool `json:"color,omitempty"`
	Protected            bool `json:"protected,omitempty"`
	Amount               int  `json:"amount,omitempty"`
	binding              string
	Pass                 bool `json:"pass,omitempty"`
	verifier             [32]byte
	Queue                *jobWatch    `json:"queue,omitempty"`
	Release              *releaseInfo `json:"release,omitempty"`
	Reason               string       `json:"reason,omitempty"`
	ID                   string       `json:"id"`
	State                string       `json:"state"`
	Pages                int          `json:"pages"`
	Copies               int          `json:"copies"`
	Duplex               bool         `json:"duplex"`
	Job                  int          `json:"job,omitempty"`
	Phone                bool         `json:"phone,omitempty"`
	guest, pin           string
	pixels               []byte
	attempts             int
	expires, lockedUntil time.Time
}
type counter struct {
	imports map[string]struct{}
	invites map[string]time.Time
	orders  []*order
	serial  int
}

func (o *order) active() bool { return o.State != "cancelled" && o.State != "collected" }
func (o *order) finish(state string, now time.Time) {
	o.Release = nil
	if state != "submitted" && state != "review" {
		o.Queue = nil
	}
	o.Reason = ""
	clear(o.pixels)
	o.pixels = nil
	o.State = state
	o.expires = now.Add(30 * time.Minute)
	if !o.active() {
		o.pin = ""
		clear(o.verifier[:])
		o.expires = now.Add(5 * time.Minute)
	}
}
func (s *Station) purge() {
	now := s.now()
	if s.phone != nil && !now.Before(s.phone.expires) {
		s.stopPhone()
	}
	for token, end := range s.counter.invites {
		if !now.Before(end) {
			delete(s.counter.invites, token)
		}
	}
	if s.manual != nil && !now.Before(s.manual.expires) {
		s.manual = nil
	}
	remaining := s.counter.orders[:0]
	for _, o := range s.counter.orders {
		o.Queue.refresh(s, false)
		if o.releaseActive() && !now.Before(o.Release.deadline) {
			o.unhold("releaseExpired")
		}
		if now.Before(o.expires) {
			s.flushProgress(o)
			remaining = append(remaining, o)
		} else {
			o.progress = nil
			clear(o.pixels)
			o.pixels = nil
			o.pin = ""
			clear(o.verifier[:])
			o.guest = ""
		}
	}
	clear(s.counter.orders[len(remaining):])
	s.counter.orders = remaining
}
func (s *Station) findOrder(id string) *order {
	for _, o := range s.counter.orders {
		if o.ID == id {
			return o
		}
	}
	return nil
}
func (s *Station) orderForGuest(key string) *order {
	for _, o := range s.counter.orders {
		if same(o.guest, key) {
			return o
		}
	}
	return nil
}
func (s *Station) guestRequest(w http.ResponseWriter, r *http.Request, action, key string) {
	o := s.orderForGuest(key)
	if o == nil {
		if _, ok := s.counter.invites[key]; !ok {
			fail(w, 403, "inviteExpired")
			return
		}
	}
	if action == "add" && o == nil {
		meta, err := base64.StdEncoding.DecodeString(r.Header.Get("X-PayNPrint-Plan"))
		var p Plan
		if err != nil || len(meta) > 300 || json.Unmarshal(meta, &p) != nil || p.ID != "" || !p.valid() || r.ContentLength != int64(p.byteCount()) || r.Header.Get("Content-Type") != "application/octet-stream" {
			fail(w, 400, "invalid")
			return
		}
		if s.counter.full(p.byteCount()) {
			fail(w, 409, "full")
			return
		}
		data := make([]byte, p.byteCount())
		if _, err := io.ReadFull(r.Body, data); err != nil {
			clear(data)
			fail(w, 400, "invalid")
			return
		}
		num, err := rand.Int(rand.Reader, big.NewInt(1000000))
		if err != nil {
			clear(data)
			fail(w, 503, "unavailable")
			return
		}
		s.counter.serial++
		o = &order{ID: fmt.Sprintf("PN-%04d", s.counter.serial), State: "queued", Pages: p.Pages, Copies: p.Copies, Duplex: p.Duplex, Color: p.Color, pixels: data, pin: fmt.Sprintf("%06d", num.Int64()), guest: key, expires: s.now().Add(30 * time.Minute)}
		o.Phone = s.phone != nil && same(key, s.phone.key)
		delete(s.counter.invites, key)
		s.counter.orders = append(s.counter.orders, o)
	} else if action == "request" {
		if !s.requestRelease(o, r.Header.Get("X-PayNPrint-Offer")) {
			fail(w, 409, "changed")
			return
		}
	} else if action == "cancel" {
		if o == nil || (o.State != "queued" && !o.releaseActive()) {
			fail(w, 409, "changed")
			return
		}
		o.finish("cancelled", s.now())
	} else if action != "status" && action != "add" {
		fail(w, 404, "invalid")
		return
	}
	// Repeated submissions return the original receipt, even after collection.
	if o == nil {
		reply(w, 200, map[string]any{"order": nil})
		return
	}
	s.closeAfterPickup(o)
	response := map[string]any{"order": o, "pin": o.pin, "clock": s.now().UnixMilli()}
	if o.State == "held" && o.Release != nil {
		response["offer"] = o.Release.challenge
	}
	reply(w, 200, response)
}
func (s *Station) counterRequest(w http.ResponseWriter, r *http.Request) {
	action := strings.TrimPrefix(r.URL.Path, "/counter/")
	key := r.Header.Get("X-PayNPrint-Key")
	if !same(s.Key, key) {
		s.guestRequest(w, r, action, key)
		return
	}
	if action == "import-pass" {
		s.admitPass(w, r)
		return
	}
	if strings.HasPrefix(action, "phone-") {
		s.phoneControl(w, r, action)
		return
	}
	if action == "invite" {
		if s.counter.invites == nil {
			s.counter.invites = make(map[string]time.Time)
		}
		if len(s.counter.invites) >= 64 {
			fail(w, 409, "full")
			return
		}
		key := nonce()
		s.counter.invites[key] = s.now().Add(15 * time.Minute)
		reply(w, 200, map[string]string{"guest": key})
		return
	}
	if action == "list" {
		rows := []*order{}
		updates := []syncRow{}
		for _, v := range s.counter.orders {
			if v.progress != nil && (v.progress.last != "" || len(v.progress.events) > 0) {
				updates = append(updates, v.progress.row(v.ID))
			}
			if v.active() {
				v.Queue.refresh(s, true)
				rows = append(rows, v)
			}
		}
		response := map[string]any{"orders": rows, "statusSync": updates, "clock": s.now().UnixMilli()}
		if s.manual != nil && same(s.manual.ref, r.Header.Get("X-PayNPrint-Watch")) {
			s.manual.refresh(s, true)
			response["manual"] = s.manual
		}
		reply(w, 200, response)
		return
	}
	o := s.findOrder(r.Header.Get("X-PayNPrint-Order"))
	if action == "resync" && o != nil && o.progress != nil {
		p := o.progress
		if p.blocked || p.pending != nil || len(p.events) == 0 || p.retries < 4 {
			fail(w, 409, "changed")
			return
		}
		p.retries = 0
		p.next = time.Time{}
		s.flushProgress(o)
		reply(w, 200, map[string]any{"clock": s.now().UnixMilli()})
		return
	}
	if o == nil || !o.active() {
		fail(w, 409, "changed")
		return
	}
	now := s.now()
	switch {
	case action == "view" && o.State == "queued":
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Write(o.pixels)
		return
	case action == "practice" && o.State == "queued":
		if !s.hold(o, Plan{}, false) {
			fail(w, 409, "releaseUnavailable")
			return
		}
	case action == "revoke" && o.releaseActive():
		o.unhold("releaseRevoked")
	case action == "simulate" && o.State == "queued" && !o.Protected:
		o.finish("simulated", now)
	case action == "verify" && (o.State == "submitted" || o.State == "review"):
		if !o.Queue.inspectable() {
			fail(w, 409, "queuePending")
			return
		}
		plan := Plan{Pages: o.Pages, Copies: o.Copies, Duplex: o.Duplex}
		if r.Header.Get("X-PayNPrint-Sheets") != strconv.Itoa(plan.sheets()) {
			fail(w, 409, "sheetMismatch")
			return
		}
		o.finish("ready", now)
		s.recordProgress(o, "ready")
	case action == "issue" && o.State == "submitted":
		o.finish("review", now)
		s.recordProgress(o, "review")
	case action == "void" && (o.State == "queued" || o.State == "review"):
		if !o.Queue.inspectable() {
			fail(w, 409, "queuePending")
			return
		}
		o.finish("cancelled", now)
	case action == "collect" && (o.State == "ready" || o.State == "simulated"):
		if now.Before(o.lockedUntil) {
			fail(w, 429, "waitPin")
			return
		}
		if !o.acceptsPickup(r.Header.Get("X-PayNPrint-Code")) {
			o.attempts++
			if o.attempts >= 5 {
				o.attempts = 0
				o.lockedUntil = now.Add(time.Minute)
				fail(w, 429, "waitPin")
				return
			}
			fail(w, 409, "wrongPin")
			return
		}
		o.finish("collected", now)
		s.recordProgress(o, "collected")
	default:
		fail(w, 409, "changed")
		return
	}
	s.closeAfterPickup(o)
	reply(w, 200, map[string]any{"order": o, "clock": s.now().UnixMilli()})
}
func (o *order) matches(p Plan, data []byte) bool {
	return o != nil && o.State == "queued" && o.Pages == p.Pages && o.Copies == p.Copies && o.Color == p.Color && o.Duplex == p.Duplex && bytes.Equal(o.pixels, data)
}
