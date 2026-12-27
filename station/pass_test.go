package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const passRef = "PN-ABCDEF123456"

func (f *fixture) loadPass(t *testing.T, key, id, code string, want int) {
	t.Helper()
	proof := sha256.Sum256([]byte("PNP2/" + id + "/" + code))
	verifier := hex.EncodeToString(proof[:])
	plan, _ := json.Marshal(f.p)
	r := httptest.NewRequest("POST", "http://"+f.Host+"/counter/import-pass", bytes.NewReader(f.raw))
	for k, v := range map[string]string{"Origin": "http://" + f.Host, "Content-Type": "application/octet-stream", "X-PayNPrint-Key": key, "X-PayNPrint-Pass": id, "X-PayNPrint-Verifier": verifier, "X-PayNPrint-Plan": base64.StdEncoding.EncodeToString(plan)} {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	f.handler().ServeHTTP(w, r)
	if w.Code != want || strings.Contains(w.Body.String(), verifier) || strings.Contains(w.Body.String(), code) {
		t.Fatalf("pass response %d, want %d", w.Code, want)
	}
}
func TestPassPickupAndReplay(t *testing.T) {
	f := setup()
	f.p.ID = ""
	guest := f.post(t, "counter/invite", f.Key, "", "", "", 200).Guest
	f.loadPass(t, guest, passRef, "012345", 404)
	f.loadPass(t, nonce(), passRef, "012345", 403)
	f.loadPass(t, f.Key, "PN-123", "012345", 400)
	f.loadPass(t, f.Key, passRef, "012345", 200)
	f.loadPass(t, f.Key, passRef, "012345", 409)
	rows := f.post(t, "counter/list", f.Key, "", "", "", 200).Orders
	if len(rows) != 1 || !rows[0].Pass || rows[0].ID != passRef || f.device.prompts != 0 || f.device.sent != 0 {
		t.Fatal("queue")
	}
	f.post(t, "counter/practice", f.Key, passRef, "", "", 409)
	f.post(t, "counter/view", f.Key, passRef, "", "", 200)
	f.post(t, "counter/collect", f.Key, passRef, "012345", "", 409)
	f.post(t, "counter/simulate", f.Key, passRef, "", "", 200)
	for i := 0; i < 4; i++ {
		f.post(t, "counter/collect", f.Key, passRef, "000999", "", 409)
	}
	f.post(t, "counter/collect", f.Key, passRef, "", "", 429)
	f.post(t, "counter/collect", f.Key, passRef, "012345", "", 429)
	now := time.Now().Add(61 * time.Second)
	f.now = func() time.Time { return now }
	f.post(t, "counter/collect", f.Key, passRef, "012345", "", 200)
	if o := f.findOrder(passRef); o.State != "collected" || len(o.pixels) > 0 || o.verifier != [32]byte{} {
		t.Fatal("data retained")
	}
	now = now.Add(7 * time.Minute)
	f.loadPass(t, f.Key, passRef, "012345", 409)
	if f.findOrder(passRef) != nil || f.device.sent != 0 {
		t.Fatal("replay")
	}
}
func TestPassPrintStillRequiresOperator(t *testing.T) {
	f := setup()
	f.p.ID = ""
	f.loadPass(t, f.Key, passRef, "231231", 200)
	f.p.ID = "local"
	f.post(t, "device/print", f.Key, passRef, "", "", 409)
	ticket := f.post(t, "device/check", f.Key, passRef, "", "", 200).Ticket
	f.post(t, "device/authorize", f.Key, passRef, "", ticket, 409)
	if f.device.prompts != 0 || f.device.sent != 0 {
		t.Fatal("pass released")
	}
	f.device.yes = false
	ticket = f.post(t, "device/check", f.Key, passRef, "", "", 200).Ticket
	f.post(t, "device/print", f.Key, passRef, "", ticket, 409)
	if f.device.prompts != 1 || f.device.sent != 0 {
		t.Fatal("cancel")
	}
	f.device.yes = true
	ticket = f.post(t, "device/check", f.Key, passRef, "", "", 200).Ticket
	f.post(t, "device/print", f.Key, passRef, "", ticket, 200)
	f.post(t, "device/print", f.Key, passRef, "", ticket, 409)
	if f.device.prompts != 2 || f.device.sent != 1 {
		t.Fatal("submission count")
	}
}
func TestPassRespectsCapacity(t *testing.T) {
	f := setup()
	f.p = Plan{Pages: 10, Copies: 1}
	f.raw = make([]byte, pageBytes*10)
	f.loadPass(t, f.Key, passRef, "121212", 200)
	f.loadPass(t, f.Key, "PN-000000000001", "121213", 200)
	f.loadPass(t, f.Key, "PN-000000000002", "121214", 409)
	f.post(t, "counter/void", f.Key, passRef, "", "", 200)
	f.loadPass(t, f.Key, "PN-000000000002", "121214", 200)
}
