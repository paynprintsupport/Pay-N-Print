package main

import (
	"bytes"
	"compress/gzip"
	"encoding/base64"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"
)

func TestNetworkSelection(t *testing.T) {
	for _, v := range []string{"192.168.34.5/24", "10.12.0.8/16", "172.20.7.3/23"} {
		if !privateNetwork(netip.MustParsePrefix(v)) {
			t.Fatal("missing private adapter")
		}
	}
	for _, v := range []string{"127.0.0.1/8", "0.0.0.0/0", "203.0.113.6/24", "192.168.0.3/8", "172.20.1.1/8", "169.254.1.2/16", "2001:db8::1/64", "10.0.0.1/32"} {
		if privateNetwork(netip.MustParsePrefix(v)) {
			t.Fatal("invalid adapter offered")
		}
	}
	f := setup()
	f.post(t, "counter/phone-start", f.Key, "", "", "", 409)
	if f.phone != nil || f.startPhone("0.0.0.0") == nil {
		t.Fatal("unexpected listener")
	}
}

func mobileFixture(t *testing.T) (*fixture, *phoneSession) {
	f := setup()
	f.p.ID = ""
	p := &phoneSession{host: "192.168.23.7:6000", network: phoneNetwork{prefix: netip.MustParsePrefix("192.168.23.0/24")}, claim: nonce(), expires: f.now().Add(claimTTL)}
	f.phone = p
	t.Cleanup(func() { f.stopPhone() })
	return f, p
}
func (f *fixture) phoneCall(t *testing.T, p *phoneSession, path, key string, body []byte, edit func(*http.Request), want int) counterResult {
	t.Helper()
	r := httptest.NewRequest("POST", "http://"+p.host+path, bytes.NewReader(body))
	r.RemoteAddr = "192.168.23.18:52013"
	r.Header.Set("Origin", "http://"+p.host)
	r.Header.Set("X-PayNPrint-Key", key)
	r.Header.Set("X-PayNPrint-Consent", "test-files")
	r.Header.Set("Content-Type", "application/octet-stream")
	meta, _ := json.Marshal(f.p)
	r.Header.Set("X-PayNPrint-Plan", base64.StdEncoding.EncodeToString(meta))
	if edit != nil {
		edit(r)
	}
	w := httptest.NewRecorder()
	f.phoneHandler(p).ServeHTTP(w, r)
	if w.Code != want {
		t.Fatalf("%s returned %d, want %d", path, w.Code, want)
	}
	var v counterResult
	if !strings.HasPrefix(w.Header().Get("Content-Type"), "application/json") || json.Unmarshal(w.Body.Bytes(), &v) != nil || strings.Contains(w.Body.String(), f.Key) {
		t.Fatal("unexpected mobile response")
	}
	return v
}
func TestPhoneBoundary(t *testing.T) {
	f, p := mobileFixture(t)
	for _, path := range []string{"/device/list", "/device/check", "/device/print", "/counter/list", "/counter/view", "/counter/collect", "/counter/phone-start", "/phone/list", "/phone/verify"} {
		f.phoneCall(t, p, path, f.Key, nil, nil, 404)
	}
	for _, edit := range []func(*http.Request){
		func(r *http.Request) { r.Host = "wrong.test" },
		func(r *http.Request) { r.Header.Set("Origin", "https://wrong.test") },
		func(r *http.Request) { r.RemoteAddr = "192.168.24.1:53" },
		func(r *http.Request) { r.RemoteAddr = "[::1]:4321" },
	} {
		f.phoneCall(t, p, "/phone/pair", p.claim, nil, edit, 403)
	}
	if f.device.sent != 0 || f.device.prompts != 0 || p.claim == "" {
		t.Fatal("phone reached operator functions")
	}
}
func TestPhonePairingOneUse(t *testing.T) {
	f, p := mobileFixture(t)
	qr := p.claim
	f.phoneCall(t, p, "/phone/add", qr, f.raw, nil, 403)
	key := f.phoneCall(t, p, "/phone/pair", qr, nil, nil, 200).Guest
	if len(key) != 64 || key == qr || p.claim != "" {
		t.Fatal("failed rotation")
	}
	f.phoneCall(t, p, "/phone/pair", qr, nil, nil, 403)
	f.phoneCall(t, p, "/phone/status", qr, nil, nil, 403)
	f.phoneCall(t, p, "/phone/status", key, nil, func(r *http.Request) { r.RemoteAddr = "192.168.23.19:4001" }, 403)
	f.phoneCall(t, p, "/phone/status", key, nil, nil, 200)
	f.stopPhone()
	f.phoneCall(t, p, "/phone/status", key, nil, nil, 403)
}
func compressTest(b []byte) []byte {
	var buf bytes.Buffer
	z := gzip.NewWriter(&buf)
	z.Write(b)
	z.Close()
	return buf.Bytes()
}
func gz(r *http.Request) { r.Header.Set("X-PayNPrint-Encoding", "gzip") }
func TestBoundedPhoneTransfers(t *testing.T) {
	f, p := mobileFixture(t)
	key := f.phoneCall(t, p, "/phone/pair", p.claim, nil, nil, 200).Guest
	f.phoneCall(t, p, "/phone/add", key, f.raw, func(r *http.Request) { r.Header.Del("X-PayNPrint-Consent") }, 400)
	f.phoneCall(t, p, "/phone/add", key, []byte("broken"), gz, 400)
	f.phoneCall(t, p, "/phone/add", key, compressTest(f.raw[1:]), gz, 400)
	f.phoneCall(t, p, "/phone/add", key, compressTest(append(f.raw, 1)), gz, 400)
	f.phoneCall(t, p, "/phone/add", key, f.raw, func(r *http.Request) { r.Header.Set("X-PayNPrint-Encoding", "unexpected") }, 400)
	if len(f.counter.orders) != 0 {
		t.Fatal("rejected upload leaked into queue")
	}
	for j := range f.raw {
		f.raw[j] = byte(j)
	}
	result := f.phoneCall(t, p, "/phone/add", key, compressTest(f.raw), gz, 200)
	if result.Order == nil || !result.Order.Phone || len(result.Pin) != 6 || !bytes.Equal(f.findOrder(result.Order.ID).pixels, f.raw) {
		t.Fatal("incorrect mobile job")
	}
	if got := f.phoneCall(t, p, "/phone/add", key, f.raw, nil, 200); got.Order.ID != result.Order.ID || len(f.counter.orders) != 1 {
		t.Fatal("duplicate queue insertion")
	}
	f.post(t, "counter/simulate", f.Key, result.Order.ID, "", "", 200)
	f.post(t, "counter/collect", f.Key, result.Order.ID, result.Pin, "", 200)
	last := f.phoneCall(t, p, "/phone/status", key, nil, nil, 200)
	if last.Order.State != "collected" || last.Pin != "" || p.expires.Sub(f.now()) > 30*time.Second {
		t.Fatal("invalid final receipt")
	}
}
func TestPhoneCancellation(t *testing.T) {
	f, p := mobileFixture(t)
	key := f.phoneCall(t, p, "/phone/pair", p.claim, nil, nil, 200).Guest
	id := f.phoneCall(t, p, "/phone/add", key, f.raw, nil, 200).Order.ID
	f.phoneCall(t, p, "/phone/cancel", key, nil, nil, 200)
	if f.findOrder(id).pixels != nil || f.findOrder(id).State != "cancelled" {
		t.Fatal("cancel did not clear payload")
	}
}
func TestPhoneTimeoutAndStop(t *testing.T) {
	f, p := mobileFixture(t)
	now := p.expires
	f.now = func() time.Time { return now }
	f.phoneCall(t, p, "/phone/pair", p.claim, nil, nil, 403)
	if f.phone != nil {
		t.Fatal("expired QR retained")
	}
	// Exercise a real guest listener strictly on loopback in this test.
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := ln.Addr().String()
	f.servePhone(ln, phoneNetwork{prefix: netip.MustParsePrefix("127.0.0.0/8")})
	client := http.Client{Timeout: 3 * time.Second}
	r, err := client.Get("http://" + addr + "/?phone")
	if err != nil {
		t.Fatal(err)
	}
	r.Body.Close()
	if r.StatusCode != 200 || r.Header.Get("Cache-Control") != "no-store" {
		t.Fatal("guest page unavailable")
	}
	f.post(t, "counter/phone-stop", f.Key, "", "", "", 200)
	if conn, err := net.DialTimeout("tcp4", addr, time.Second); err == nil {
		conn.Close()
		t.Fatal("guest socket still open")
	}
}
