package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type portalTransport func(*http.Request) (*http.Response, error)

func (p portalTransport) RoundTrip(r *http.Request) (*http.Response, error) { return p(r) }
func TestReadOnlyPortal(t *testing.T) {
	f := setup()
	link := strings.Repeat("A", 12) + "." + strings.Repeat("C", 64)
	request := func() *http.Request {
		r := httptest.NewRequest("POST", "http://"+f.Host+"/device/network", strings.NewReader(link))
		r.Header.Set("Origin", "http://"+f.Host)
		return r
	}
	w := httptest.NewRecorder()
	f.handler().ServeHTTP(w, request())
	if w.Code != 403 {
		t.Fatal("operator access required")
	}
	w = httptest.NewRecorder()
	f.portalRequest(w, request(), portalTransport(func(r *http.Request) (*http.Response, error) {
		raw, _ := io.ReadAll(r.Body)
		if r.URL.String() != portalOrigin+"/api/shops" || r.Header.Get("Origin") != portalOrigin || r.Header.Get("X-PnP-Shop") != "1" || r.Header.Get("X-PayNPrint-Key") != "" || !strings.Contains(string(raw), "stationJobs") {
			t.Fatal("wrong service request")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader("{\"name\":\"Test\",\"jobs\":[{\"ref\":\"PN-123456789ABC\",\"tracking\":\"hidden\"}]}"))}, nil
	}))
	if w.Code != 200 || strings.Contains(w.Body.String(), "hidden") || !strings.Contains(w.Body.String(), "PN-123456789ABC") {
		t.Fatal("wrong data projection")
	}
}

func TestAgentStatus(t *testing.T) {
	f := setup()
	id := displayID("Local", "Device", "USB0")
	f.device.printer.ID = id
	for _, test := range []struct {
		driver, expected string
		two              bool
	}{
		{"ready", "ready", true}, {"paper", "attention", false}, {"offline", "offline", false}, {"busy", "busy", false},
	} {
		f.device.printer.Status = test.driver
		state, two, _, _ := f.reportStatus(id)
		if state != test.expected || two != test.two {
			t.Fatal("unexpected status", state, two)
		}
	}
	f.device.printer.Status = "ready"
	r := httptest.NewRequest("POST", "http://"+f.Host+"/device/signal", strings.NewReader(strings.Repeat("A", 12)+"."+strings.Repeat("B", 64)))
	r.Header.Set("X-PayNPrint-Printer", id)
	w := httptest.NewRecorder()
	f.portalRequest(w, r, portalTransport(func(r *http.Request) (*http.Response, error) {
		body, _ := io.ReadAll(r.Body)
		if !strings.Contains(string(body), "stationPulse") || strings.Contains(string(body), id) || strings.Contains(string(body), "Canon") || !strings.Contains(string(body), "ready") {
			t.Fatal("invalid signal")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader("{\"name\":\"Test\",\"jobs\":[]}"))}, nil
	}))
	if w.Code != 200 || f.device.sent != 0 || f.device.prompts != 0 {
		t.Fatal("no print during readiness checks")
	}
}
