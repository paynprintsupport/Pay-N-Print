package main

import (
	"bytes"
	"crypto/sha256"
	"testing"
)

func TestColorNegotiationAndBGR(t *testing.T) {
	b := make([]byte, 224)
	le.PutUint16(b[68:], 220)
	le.PutUint16(b[70:], 4)
	b[223] = 11
	for _, two := range []bool{false, true} {
		if !requestMode(b, two, true) || !checkMode(b, two, true) || checkMode(b, two, false) || le.Uint16(b[92:]) != 2 || b[223] != 11 {
			t.Fatal("requested mode")
		}
		le.PutUint32(b[72:], le.Uint32(b[72:])&^color)
		if checkMode(b, two, true) {
			t.Fatal("colour silently dropped")
		}
		le.PutUint32(b[72:], le.Uint32(b[72:])|color)
		le.PutUint16(b[92:], 1)
		if checkMode(b, two, true) || !checkMode(b, two, false) {
			t.Fatal("driver only supports grayscale")
		}
	}
	dst := make([]byte, 12)
	fillColorDIB(dst, []byte{255, 0, 0, 0, 255, 0, 0, 0, 255, 10, 20, 30}, 2, 2)
	if !bytes.Equal(dst, []byte{255, 0, 0, 30, 20, 10, 0, 0, 255, 0, 255, 0}) {
		t.Fatal("invalid orientation or channel order")
	}
}

func TestColorDeviceAndTicketChecks(t *testing.T) {
	f := setup()
	f.p.Color = true
	if f.request(t, "check", "").Error != "invalid" {
		t.Fatal("incorrect raster size")
	}
	f.raw = make([]byte, 3*pageBytes)
	f.raw[0] = 247
	if f.request(t, "check", "").Status != "noColor" {
		t.Fatal("mono printer accepted")
	}
	f.device.printer.Color = true
	state, two, ink, both := f.reportStatus("local")
	if state != "ready" || !two || !ink || !both {
		t.Fatal("missing capability")
	}
	key := f.request(t, "check", "").Ticket
	f.device.printer.Color = false
	if key == "" || f.request(t, "print", key).Error != "noColor" || f.device.sent != 0 || f.device.prompts != 0 {
		t.Fatal("capability changed")
	}
	f.device.printer.Color = true
	key = f.request(t, "check", "").Ticket
	f.raw[1] = 12
	if f.request(t, "print", key).Error != "expired" {
		t.Fatal("changed color bytes")
	}
	key = f.request(t, "check", "").Ticket
	if key == "" || f.request(t, "print", key).Status != "submitted" || f.device.sent != 1 {
		t.Fatal("colour job not submitted to fake driver")
	}
	if (Plan{Color: true, Pages: 7, Copies: 1}).valid() || !(Plan{Color: true, Pages: 6, Copies: 1}).valid() {
		t.Fatal("page limit")
	}
}

func TestColorPassLimitsAndPickup(t *testing.T) {
	o := &order{ID: passRef, Pass: true, Color: true, State: "queued", Pages: 6, Copies: 1, pixels: make([]byte, 18*pageBytes)}
	c := counter{orders: []*order{o}}
	if !c.full(3*pageBytes) || c.full(2*pageBytes) {
		t.Fatal("memory bound")
	}
	o.verifier = sha256.Sum256([]byte("PNP3/" + passRef + "/034512"))
	if !o.acceptsPickup("034512") || o.acceptsPickup("034511") {
		t.Fatal("PIN")
	}
	o.Color = false
	if o.acceptsPickup("034512") {
		t.Fatal("mixed version")
	}
}
