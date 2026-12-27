package main

import (
	"crypto/sha256"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

func waitProgress(t *testing.T, f *fixture, o *order) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for len(o.progress.pending) == 0 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if len(o.progress.pending) == 0 {
		t.Fatal("missing result")
	}
	f.purge()
}
func statusAck(code int, ref, event string) *http.Response {
	b, _ := json.Marshal(map[string]any{"recorded": true, "ref": ref, "event": event})
	return &http.Response{StatusCode: code, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(string(b)))}
}
func newProgressFixture() (*fixture, *order) {
	f := setup()
	o := &order{ID: passRef, Pages: 3, Duplex: true, Copies: 2, Protected: true, Pass: true, State: "submitted", expires: f.now().Add(time.Minute), progress: &stationProgress{shop: "001122334455", attempt: strings.ToUpper(nonce())}}
	o.verifier = sha256.Sum256([]byte("PNP2/" + passRef + "/743593"))
	f.counter.orders = []*order{o}
	return f, o
}
func TestStationEventsNeedPaperAndPIN(t *testing.T) {
	f, o := newProgressFixture()
	progress := o.progress
	attempt := progress.attempt
	events := make(chan string, 3)
	f.claimTransport = portalTransport(func(r *http.Request) (*http.Response, error) {
		var m map[string]any
		if r.URL.String() != portalOrigin+"/api/shops" || r.Header.Get("Origin") != portalOrigin || r.Method != "POST" || r.Header.Get("X-PnP-Shop") != "1" || json.NewDecoder(r.Body).Decode(&m) != nil || len(m) != 6 || m["action"] != "stationUpdate" || m["id"] != "001122334455" || m["attempt"] != attempt || m["ref"] != passRef || m["sheets"] != float64(4) {
			t.Error("unexpected station fields")
		}
		event, _ := m["event"].(string)
		events <- event
		return statusAck(200, passRef, event), nil
	})
	f.post(t, "counter/verify", f.Key, o.ID, "3", "", 409)
	f.post(t, "counter/collect", f.Key, o.ID, "743593", "", 409)
	if progress.pending != nil {
		t.Fatal("started before sheet check")
	}
	f.post(t, "counter/verify", f.Key, o.ID, "4", "", 200)
	f.post(t, "counter/collect", f.Key, o.ID, "111111", "", 409)
	if len(progress.events) > 1 || o.State != "ready" {
		t.Fatal("bad PIN")
	}
	f.post(t, "counter/collect", f.Key, o.ID, "743593", "", 200)
	for progress.pending != nil {
		waitProgress(t, f, o)
	}
	if len(events) != 2 || <-events != "ready" || <-events != "collected" || progress.last != "collected" || progress.attempt != "" || f.device.sent != 0 {
		t.Fatal("event order or duplicate print")
	}
	raw, _ := json.Marshal([]any{o, progress.row(o.ID)})
	for _, secret := range []string{attempt, "743593", "001122334455"} {
		if strings.Contains(string(raw), secret) {
			t.Fatal("private data exposed")
		}
	}
}
func TestStationEventsRetryWithoutReprinting(t *testing.T) {
	f, o := newProgressFixture()
	clock := time.Now()
	f.now = func() time.Time { return clock }
	count := 0
	f.claimTransport = portalTransport(func(r *http.Request) (*http.Response, error) {
		count++
		switch count {
		case 1:
			return statusAck(200, passRef, "wrong"), nil
		case 2:
			return statusAck(409, passRef, "review"), nil
		case 3:
			return statusAck(503, passRef, "review"), nil
		case 4:
			return statusAck(429, passRef, "review"), nil
		default:
			return statusAck(200, passRef, "review"), nil
		}
	})
	f.post(t, "counter/issue", f.Key, o.ID, "", "", 200)
	for n := 1; n <= 4; n++ {
		waitProgress(t, f, o)
		if o.progress.pending != nil || count != n {
			t.Fatal("no backoff")
		}
		clock = clock.Add(10 * time.Second)
		if n == 3 {
			clock = clock.Add(7 * time.Second)
		}
		f.purge()
	}
	if o.progress.row(o.ID).Status != "retry" {
		t.Fatal("missing warning")
	}
	f.post(t, "counter/resync", f.Key, o.ID, "", "", 200)
	waitProgress(t, f, o)
	f.post(t, "counter/resync", f.Key, o.ID, "", "", 409)
	if count != 5 || o.progress.row(o.ID).Status != "synced" || f.device.sent != 0 || o.State != "review" {
		t.Fatal("retry")
	}
}
func TestStationUpdateRevokedOrLegacy(t *testing.T) {
	f, o := newProgressFixture()
	f.claimTransport = portalTransport(func(r *http.Request) (*http.Response, error) { return statusAck(401, passRef, "review"), nil })
	f.recordProgress(o, "review")
	waitProgress(t, f, o)
	if o.progress.row(o.ID).Status != "manual" || o.progress.attempt != "" {
		t.Fatal("key retained")
	}
	f.post(t, "counter/resync", f.Key, o.ID, "", "", 409)
	o.progress = nil
	f.post(t, "counter/verify", f.Key, o.ID, "4", "", 200)
	if o.progress != nil || f.device.sent != 0 {
		t.Fatal("offline sync")
	}
}
