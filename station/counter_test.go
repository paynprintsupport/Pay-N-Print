package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type counterResult struct {
	Offer, Grant                      string
	Order                             *order
	Orders                            []order
	Guest, Pin, Ticket, Error, Status string
}

func (f *fixture) post(t *testing.T, action, key, id, pin, ticket string, expected int) counterResult {
	t.Helper()
	var data []byte
	if action == "counter/add" || (strings.HasPrefix(action, "device/") && action != "device/dispatch") {
		data = f.raw
	}
	r := httptest.NewRequest("POST", "http://"+f.Host+"/"+action, bytes.NewReader(data))
	meta, _ := json.Marshal(f.p)
	r.Header.Set("Origin", "http://"+f.Host)
	r.Header.Set("Content-Type", "application/octet-stream")
	r.Header.Set("X-PayNPrint-Plan", base64.StdEncoding.EncodeToString(meta))
	r.Header.Set("X-PayNPrint-Key", key)
	r.Header.Set("X-PayNPrint-Order", id)
	r.Header.Set("X-PayNPrint-Code", pin)
	r.Header.Set("X-PayNPrint-Ticket", ticket)
	if action == "device/dispatch" {
		r.Header.Set("X-PayNPrint-Grant", ticket)
	}
	if action == "counter/verify" {
		r.Header.Set("X-PayNPrint-Sheets", pin)
	}
	if action == "counter/request" {
		r.Header.Set("X-PayNPrint-Offer", ticket)
	}
	w := httptest.NewRecorder()
	f.handler().ServeHTTP(w, r)
	if w.Code != expected {
		t.Fatalf("%s returned %d, expected %d", action, w.Code, expected)
	}
	var result counterResult
	if action == "counter/view" && expected == 200 {
		if !bytes.Equal(w.Body.Bytes(), f.raw) {
			t.Fatal("changed document")
		}
	} else if json.Unmarshal(w.Body.Bytes(), &result) != nil {
		t.Fatal("invalid response")
	}
	if key == f.Key && (result.Pin != "" || strings.Contains(w.Body.String(), "pixels") || strings.Contains(w.Body.String(), f.Key)) {
		t.Fatal("private data in staff response")
	}
	return result
}
func (f *fixture) orderTest(t *testing.T) (string, string, string) {
	t.Helper()
	f.p.ID = ""
	key := f.post(t, "counter/invite", f.Key, "", "", "", 200).Guest
	result := f.post(t, "counter/add", key, "", "", "", 200)
	if result.Order == nil || result.Order.State != "queued" || len(result.Pin) != 6 || len(key) != 64 {
		t.Fatal("receipt")
	}
	return result.Order.ID, key, result.Pin
}
func TestOrderPrivacyAndCancel(t *testing.T) {
	f := setup()
	id, guest, pin := f.orderTest(t)
	id2, guest2, _ := f.orderTest(t)
	if id == id2 || guest2 == guest {
		t.Fatal("order collision")
	}
	if f.post(t, "counter/add", guest, "", "", "", 200).Order.ID != id {
		t.Fatal("duplicate")
	}
	if f.post(t, "counter/status", guest, id2, "", "", 200).Pin != pin {
		t.Fatal("incorrect owner")
	}
	f.post(t, "counter/list", guest, "", "", "", 404)
	f.post(t, "counter/view", guest, id, "", "", 404)
	f.post(t, "device/list", guest, "", "", "", 403)
	f.post(t, "counter/status", nonce(), id, "", "", 403)
	if len(f.post(t, "counter/list", f.Key, "", "", "", 200).Orders) != 2 {
		t.Fatal("queue")
	}
	f.post(t, "counter/view", f.Key, id, "", "", 200)
	f.post(t, "counter/cancel", guest, id2, "", "", 200)
	if f.findOrder(id).pixels != nil || f.findOrder(id).pin != "" || f.findOrder(id2).State != "queued" {
		t.Fatal("cancellation")
	}
	f.post(t, "counter/view", f.Key, id, "", "", 409)
}
func TestPickupRequiresReadyAndPin(t *testing.T) {
	f := setup()
	now := time.Now()
	f.now = func() time.Time { return now }
	id, guest, pin := f.orderTest(t)
	f.post(t, "counter/collect", f.Key, id, pin, "", 409)
	f.post(t, "counter/simulate", f.Key, id, "", "", 200)
	f.post(t, "counter/cancel", guest, id, "", "", 409)
	for i := 0; i < 4; i++ {
		f.post(t, "counter/collect", f.Key, id, "bad", "", 409)
	}
	f.post(t, "counter/collect", f.Key, id, "bad", "", 429)
	f.post(t, "counter/collect", f.Key, id, pin, "", 429)
	now = now.Add(time.Minute)
	f.post(t, "counter/collect", f.Key, id, pin, "", 200)
	f.post(t, "counter/collect", f.Key, id, pin, "", 409)
	last := f.post(t, "counter/status", guest, "", "", "", 200)
	if last.Order.State != "collected" || last.Pin != "" || f.device.sent != 0 {
		t.Fatal("paper-free pickup")
	}
}
func TestOrderPrintAndVerification(t *testing.T) {
	f := setup()
	id, _, pin := f.orderTest(t)
	f.p.ID = "local"
	f.raw[12] = 77
	f.post(t, "device/check", f.Key, id, "", "", 409)
	f.raw[12] = 0
	f.p.Copies = 2
	f.post(t, "device/check", f.Key, id, "", "", 409)
	f.p.Copies = 1
	ticket := f.post(t, "device/check", f.Key, id, "", "", 200).Ticket
	f.post(t, "device/print", f.Key, "", "", ticket, 409)
	f.post(t, "device/print", f.Key, id, "", ticket, 200)
	if f.findOrder(id).State != "submitted" || f.findOrder(id).pixels != nil {
		t.Fatal("wrong print state")
	}
	f.post(t, "device/print", f.Key, id, "", ticket, 409)
	f.post(t, "counter/collect", f.Key, id, pin, "", 409)
	f.post(t, "counter/verify", f.Key, id, "1", "", 200)
	f.post(t, "counter/collect", f.Key, id, pin, "", 200)
	if f.device.sent != 1 {
		t.Fatal("duplicate")
	}
}
func TestCounterRechecksOrder(t *testing.T) {
	f := setup()
	id, guest, _ := f.orderTest(t)
	f.p.ID = "local"
	ticket := f.post(t, "device/check", f.Key, id, "", "", 200).Ticket
	f.post(t, "counter/cancel", guest, id, "", "", 200)
	f.post(t, "device/print", f.Key, id, "", ticket, 409)
	if f.device.sent != 0 || f.device.prompts != 0 {
		t.Fatal("printed cancelled document")
	}
}
func TestHoldOnDriverFailure(t *testing.T) {
	f := setup()
	id, _, pin := f.orderTest(t)
	f.p.ID = "local"
	f.device.fail = true
	ticket := f.post(t, "device/check", f.Key, id, "", "", 200).Ticket
	f.post(t, "device/print", f.Key, id, "", ticket, 500)
	if f.findOrder(id).State != "review" || f.findOrder(id).pixels != nil {
		t.Fatal("missing hold")
	}
	f.post(t, "counter/collect", f.Key, id, pin, "", 409)
	f.post(t, "device/check", f.Key, id, "", "", 409)
	f.post(t, "counter/void", f.Key, id, "", "", 200)
}
func TestLimitsAndExpiration(t *testing.T) {
	f := setup()
	now := time.Now()
	f.now = func() time.Time { return now }
	id, guest, _ := f.orderTest(t)
	for i := 1; i < 8; i++ {
		f.orderTest(t)
	}
	key := f.post(t, "counter/invite", f.Key, "", "", "", 200).Guest
	f.post(t, "counter/add", key, "", "", "", 409)
	now = now.Add(31 * time.Minute)
	f.post(t, "counter/status", guest, id, "", "", 403)
	f.post(t, "counter/add", key, "", "", "", 403)
	if f.findOrder(id) != nil || len(f.counter.orders) != 0 {
		t.Fatal("expired order")
	}
}
