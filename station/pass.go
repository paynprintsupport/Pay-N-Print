package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"time"
)

var passID = regexp.MustCompile("^PN-[0-9A-F]{12}$")
var pickupDigits = regexp.MustCompile("^[0-9]{6}$")

// Only the loopback operator can admit a pass. Its caller has already opened
// the encrypted file. Never treat the file, its reference or PIN as payment.
func (s *Station) admitPass(w http.ResponseWriter, r *http.Request) {
	id := r.Header.Get("X-PayNPrint-Pass")
	binding, rawAmount := r.Header.Get("X-PayNPrint-Binding"), r.Header.Get("X-PayNPrint-Amount")
	amount := 0
	if binding != "" || rawAmount != "" {
		value, err := strconv.Atoi(rawAmount)
		if !printerToken.MatchString(binding) || err != nil || value < 50 || value > 200000 {
			fail(w, 400, "invalid")
			return
		}
		amount = value
	}
	proof, err := hex.DecodeString(r.Header.Get("X-PayNPrint-Verifier"))
	if !passID.MatchString(id) || err != nil || len(proof) != sha256.Size {
		fail(w, 400, "invalid")
		return
	}
	if quote := r.Header.Get("X-PayNPrint-Quote"); quote != "" {
		value, err := strconv.Atoi(quote)
		if binding != "" || err != nil || value < 50 || value > 200000 {
			fail(w, 400, "invalid")
			return
		}
		amount = value
	}
	meta, err := base64.StdEncoding.DecodeString(r.Header.Get("X-PayNPrint-Plan"))
	var p Plan
	if err != nil || len(meta) > 300 || json.Unmarshal(meta, &p) != nil || p.ID != "" || !p.valid() || r.ContentLength != int64(p.byteCount()) || r.Header.Get("Content-Type") != "application/octet-stream" {
		fail(w, 400, "invalid")
		return
	}
	if _, ok := s.counter.imports[id]; ok {
		fail(w, 409, "duplicatePass")
		return
	}
	if len(s.counter.imports) >= 4096 || s.counter.full(p.byteCount()) {
		fail(w, 409, "full")
		return
	}
	pixels := make([]byte, p.byteCount())
	if _, err := io.ReadFull(r.Body, pixels); err != nil {
		clear(pixels)
		fail(w, 400, "invalid")
		return
	}
	// Keep just the reference until the process exits to reject repeat imports,
	// including after a collected/cancelled order has been purged.
	if s.counter.imports == nil {
		s.counter.imports = make(map[string]struct{})
	}
	s.counter.imports[id] = struct{}{}
	o := &order{ID: id, Pass: true, Protected: binding != "", binding: binding, Amount: amount, State: "queued", Pages: p.Pages, Copies: p.Copies, Duplex: p.Duplex, Color: p.Color, pixels: pixels, expires: s.now().Add(30 * time.Minute)}
	copy(o.verifier[:], proof)
	s.counter.orders = append(s.counter.orders, o)
	reply(w, 200, map[string]any{"order": o})
}

func (c *counter) full(incoming int) bool {
	n, used := 0, 0
	for _, v := range c.orders {
		if v.active() {
			n++
		}
		used += len(v.pixels)
	}
	return n >= 8 || len(c.orders) >= 100 || used+incoming > 20*pageBytes
}

func (o *order) acceptsPickup(pin string) bool {
	if !pickupDigits.MatchString(pin) {
		return false
	}
	if !o.Pass {
		return subtle.ConstantTimeCompare([]byte(o.pin), []byte(pin)) == 1
	}
	tag := "PNP2/"
	if o.Color {
		tag = "PNP3/"
	}
	sum := sha256.Sum256([]byte(tag + o.ID + "/" + pin))
	return subtle.ConstantTimeCompare(sum[:], o.verifier[:]) == 1
}
