package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"
)

func (d *fakeDevice) ConfirmRelease(printer Printer, p Plan, id string) bool {
	if !strings.HasPrefix(id, "PN-") {
		return false
	}
	return d.Confirm(printer, p)
}
func (f *fixture) prepareRelease(t *testing.T, id, guest string) (string, string) {
	t.Helper()
	f.p.ID = "local"
	check := f.post(t, "device/check", f.Key, id, "", "", 200)
	r := f.post(t, "device/authorize", f.Key, id, "", check.Ticket, 200)
	if len(r.Grant) != 64 || r.Order == nil || r.Order.Release.Mode != "paper" || r.Order.State != "held" || r.Offer != "" || r.Pin != "" {
		t.Fatal("invalid operator grant")
	}
	receipt := f.post(t, "counter/status", guest, "", "", "", 200)
	if len(receipt.Offer) != 64 || receipt.Grant != "" || receipt.Offer == r.Grant {
		t.Fatal("guest and operator secrets mixed")
	}
	return r.Grant, receipt.Offer
}
func TestReleaseSingleUse(t *testing.T) {
	f := setup()
	id, guest, pin := f.orderTest(t)
	grant, offer := f.prepareRelease(t, id, guest)
	if f.device.sent != 0 || f.device.prompts != 1 {
		t.Fatal("paper used at approval")
	}
	f.post(t, "device/dispatch", f.Key, id, "", grant, 409)
	f.post(t, "counter/request", guest, "", "", nonce(), 409)
	f.post(t, "counter/request", guest, "", "", offer, 200)
	if f.device.sent != 0 {
		t.Fatal("customer called driver")
	}
	f.post(t, "counter/request", guest, "", "", offer, 409)
	f.post(t, "device/dispatch", guest, id, "", grant, 403)
	f.post(t, "device/dispatch", f.Key, id, "", offer, 409)
	f.post(t, "device/dispatch", f.Key, id, "", grant, 200)
	f.post(t, "device/dispatch", f.Key, id, "", grant, 409)
	f.post(t, "counter/collect", f.Key, id, pin, "", 409)
	o := f.findOrder(id)
	if f.device.sent != 1 || f.device.prompts != 1 || o.Job != 22 || o.State != "submitted" || o.pixels != nil || o.Release != nil {
		t.Fatal("invalid spool state")
	}
	f.post(t, "counter/verify", f.Key, id, "1", "", 200)
	f.post(t, "counter/collect", f.Key, id, pin, "", 200)
}
func TestReleaseIsolation(t *testing.T) {
	f := setup()
	id, guest, _ := f.orderTest(t)
	other, second, _ := f.orderTest(t)
	grant, offer := f.prepareRelease(t, id, guest)
	b, _ := json.Marshal(f.findOrder(id))
	for _, secret := range []string{grant, offer, guest, f.Key} {
		if strings.Contains(string(b), secret) {
			t.Fatal("secret in public order")
		}
	}
	f.post(t, "counter/request", second, id, "", offer, 409)
	f.post(t, "device/check", f.Key, other, "", "", 409)
	f.post(t, "counter/request", guest, "", "", offer, 200)
	f.post(t, "device/dispatch", f.Key, other, "", grant, 409)
	f.post(t, "counter/revoke", f.Key, id, "", "", 200)
	f.post(t, "device/dispatch", f.Key, id, "", grant, 409)
	f.post(t, "counter/practice", f.Key, id, "", "", 200)
	f.post(t, "counter/request", guest, "", "", offer, 409)
	if f.device.sent != 0 {
		t.Fatal("replayed previous approval")
	}
}
func TestReleaseApprovalRequired(t *testing.T) {
	for _, reason := range []string{"reject", "jam", "no-ticket", "no-order"} {
		f := setup()
		id, _, _ := f.orderTest(t)
		f.p.ID = "local"
		if reason == "no-order" {
			id = ""
		}
		ticket := f.post(t, "device/check", f.Key, id, "", "", 200).Ticket
		if reason == "reject" {
			f.device.yes = false
		}
		if reason == "jam" {
			f.device.jam = true
		}
		if reason == "no-ticket" {
			ticket = ""
		}
		f.post(t, "device/authorize", f.Key, id, "", ticket, 409)
		if f.paperHeld() || f.device.sent != 0 {
			t.Fatal(reason)
		}
	}
}
func TestReleaseTimeouts(t *testing.T) {
	for _, kind := range []string{"held", "requested"} {
		f := setup()
		now := time.Now()
		f.now = func() time.Time { return now }
		id, guest, _ := f.orderTest(t)
		grant, offer := f.prepareRelease(t, id, guest)
		if kind == "held" {
			now = now.Add(2 * time.Minute)
			f.post(t, "counter/request", guest, "", "", offer, 409)
		} else {
			f.post(t, "counter/request", guest, "", "", offer, 200)
			now = now.Add(15 * time.Second)
		}
		f.post(t, "device/dispatch", f.Key, id, "", grant, 409)
		o := f.findOrder(id)
		if f.device.sent != 0 || o.State != "queued" || o.Reason != "releaseExpired" || o.Release != nil {
			t.Fatal(kind)
		}
	}
}
func TestReleaseRecheck(t *testing.T) {
	for _, reason := range []string{"paper", "missing", "duplex", "copies", "pixels", "cancel", "offline", "busy", "driver"} {
		f := setup()
		id, guest, _ := f.orderTest(t)
		grant, offer := f.prepareRelease(t, id, guest)
		f.post(t, "counter/request", guest, "", "", offer, 200)
		o := f.findOrder(id)
		expected := 409
		switch reason {
		case "missing":
			f.device.printer.ID = "replacement"
		case "duplex":
			o.Duplex = true
		case "copies":
			o.Copies = 2
		case "pixels":
			o.pixels[1] = 77
		case "cancel":
			f.post(t, "counter/cancel", guest, "", "", "", 200)
		case "driver":
			f.device.fail = true
			expected = 500
		default:
			f.device.printer.Status = reason
		}
		f.post(t, "device/dispatch", f.Key, id, "", grant, expected)
		f.post(t, "device/dispatch", f.Key, id, "", grant, 409)
		if reason == "driver" {
			if f.device.sent != 1 || o.pixels != nil || o.State != "review" {
				t.Fatal("uncertain output must be held")
			}
		} else if f.device.sent != 0 || o.Release != nil {
			t.Fatal(reason)
		}
	}
}
func TestPracticeRelease(t *testing.T) {
	f := setup()
	id, guest, pin := f.orderTest(t)
	f.post(t, "counter/practice", guest, id, "", "", 404)
	f.post(t, "counter/practice", f.Key, id, "", "", 200)
	receipt := f.post(t, "counter/status", guest, "", "", "", 200)
	if receipt.Order.Release.Mode != "practice" {
		t.Fatal("wrong mode")
	}
	f.post(t, "counter/request", guest, "", "", receipt.Offer, 200)
	f.post(t, "counter/collect", f.Key, id, pin, "", 200)
	if f.device.sent != 0 || f.device.prompts != 0 {
		t.Fatal("practice accessed driver")
	}
}
func TestPhoneReleaseRevocation(t *testing.T) {
	f, p := mobileFixture(t)
	key := f.phoneCall(t, p, "/phone/pair", p.claim, nil, nil, 200).Guest
	id := f.phoneCall(t, p, "/phone/add", key, f.raw, nil, 200).Order.ID
	grant, offer := f.prepareRelease(t, id, key)
	f.phoneCall(t, p, "/phone/request", key, nil, func(r *http.Request) { r.Header.Set("X-PayNPrint-Offer", offer) }, 200)
	f.post(t, "counter/phone-stop", f.Key, "", "", "", 200)
	f.post(t, "device/dispatch", f.Key, id, "", grant, 409)
	if f.device.sent != 0 || f.findOrder(id).State != "queued" {
		t.Fatal("disconnected phone dispatched")
	}
}
