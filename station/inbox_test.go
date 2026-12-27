package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestInboxConfiguration(t *testing.T) {
	key := nonce()
	if newInbox("", "") != nil {
		t.Fatal("default")
	}
	for _, url := range []string{"https://paynprint.shop", "https://www.paynprint.shop.", "http://example.test", "https://user:pw@example.test", "https://example.test/a", "https://example.test?foo", "http://127.0.0.1", "http://127.0.0.2:9999"} {
		if newInbox(url, key).client != nil {
			t.Fatal(url)
		}
	}
	if newInbox("https://example.test", "short").client != nil || newInbox("https://example.test", key).client == nil {
		t.Fatal("key")
	}
}
func TestInboxBoundedSample(t *testing.T) {
	b := []byte("%PDF-sample")
	sum := sha256.Sum256(b)
	job := inboxJob{ID: nonce()[:32], Pages: 3, Copies: 2, Sides: "double", Sheets: 4, Amount: 1200, PDF: base64.StdEncoding.EncodeToString(b), Hash: hex.EncodeToString(sum[:]), Remaining: 200}
	if !job.valid() {
		t.Fatal("valid")
	}
	for _, change := range []func(*inboxJob){func(p *inboxJob) { p.Amount = 0 }, func(p *inboxJob) { p.Hash = "" }, func(p *inboxJob) { p.Pages = 11 }, func(p *inboxJob) { p.Sides = "x" }, func(p *inboxJob) { p.Sheets = 6 }, func(p *inboxJob) { p.Remaining = 0 }} {
		tmp := job
		change(&tmp)
		if tmp.valid() {
			t.Fatal("unverified packet")
		}
	}
}
func TestInboxLocalOperatorOnly(t *testing.T) {
	f := setup()
	token := nonce()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/pilot" || r.Header.Get("X-PnP-Station") != token {
			t.Error("unexpected request")
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"job": nil, "private": token})
	}))
	defer upstream.Close()
	f.inbox = newInbox(upstream.URL, token)
	request := func(key string, origin string, path string, want int) {
		req := httptest.NewRequest("POST", "http://"+f.Host+"/device/inbox-"+path, nil)
		req.Header.Set("Origin", origin)
		req.Header.Set("X-PayNPrint-Key", key)
		req.Header.Set("X-PnP-Session", nonce()[:32])
		rec := httptest.NewRecorder()
		f.handler().ServeHTTP(rec, req)
		if rec.Code != want || strings.Contains(rec.Body.String(), token) {
			t.Fatal("incorrect response", rec.Code)
		}
	}
	origin := "http://" + f.Host
	request(nonce(), origin, "next", 403)
	request(f.Key, "https://example.test", "next", 403)
	request(f.Key, origin, "done", 400)
	request(f.Key, origin, "mode", 200)
	request(f.Key, origin, "next", 200)
	if f.device.sent != 0 || f.device.prompts != 0 {
		t.Fatal("printer called")
	}
}
func TestInboxRejectsRedirect(t *testing.T) {
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Error("followed redirect") }))
	defer target.Close()
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, target.URL, 307) }))
	defer origin.Close()
	if _, err := newInbox(origin.URL, nonce()).call(context.Background(), nonce()[:32], ""); err == nil {
		t.Fatal("redirect")
	}
}
