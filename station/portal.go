package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"time"
)

const portalOrigin = "https://www.paynprint.shop"

var portalLink = regexp.MustCompile("^[A-F0-9]{12}[.][A-F0-9]{64}$")

// This endpoint lists orders, reports status and fetches encrypted files. Claims are separate.
type portalQueue struct {
	State  string `json:"state"`
	Duplex bool   `json:"duplex"`
	Name   string `json:"name"`
	Until  int64  `json:"until"`
	Jobs   []struct {
		Color     bool   `json:"color"`
		Strict    bool   `json:"strict"`
		FileUntil int64  `json:"fileUntil"`
		Ref       string `json:"ref"`
		Pages     int    `json:"pages"`
		Copies    int    `json:"copies"`
		Sides     string `json:"sides"`
		Status    string `json:"status"`
		Receipt   string `json:"receipt"`
		Amount    int    `json:"amount"`
	} `json:"jobs"`
}

func (s *Station) portalRequest(w http.ResponseWriter, r *http.Request, transport http.RoundTripper) {
	link, err := io.ReadAll(io.LimitReader(r.Body, 78))
	if err != nil || !portalLink.Match(link) {
		fail(w, 400, "link")
		return
	}
	params := map[string]any{"action": "stationJobs", "link": string(link)}
	ref := r.Header.Get("X-PayNPrint-Ref")
	switch r.URL.Path {
	case "/device/signal":
		state, duplex, ink, both := "stopped", false, false, false
		selected := r.Header.Get("X-PayNPrint-Printer")
		if selected != "stop" {
			if !printerToken.MatchString(selected) {
				fail(w, 400, "printer")
				return
			}
			state, duplex, ink, both = s.reportStatus(selected)
		}
		params["action"] = "stationPulse"
		params["state"] = state
		params["duplex"] = duplex
		params["color"] = ink
		params["colorDuplex"] = both
	case "/device/document":
		if !orderToken.MatchString(ref) {
			fail(w, 400, "order")
			return
		}
		params["action"] = "stationFile"
		params["protocol"] = 3
		params["ref"] = ref
	}
	body, _ := json.Marshal(params)
	req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, portalOrigin+"/api/shops", bytes.NewReader(body))
	if err != nil {
		fail(w, 503, "offline")
		return
	}
	req.Header.Set("Origin", portalOrigin)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-PnP-Shop", "1")
	client := http.Client{Transport: transport, Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		fail(w, 503, "offline")
		return
	}
	defer res.Body.Close()
	if res.StatusCode == 401 || res.StatusCode == 403 {
		fail(w, 401, "link")
		return
	}
	if r.URL.Path == "/device/document" {
		var envelope struct{ File, Binding string }
		if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 2900000)).Decode(&envelope) != nil {
			fail(w, 404, "missing")
			return
		}
		blob, err := base64.StdEncoding.DecodeString(envelope.File)
		if err != nil || len(blob) < 70 || len(blob) > 2097152 || (string(blob[:4]) != "PNP2" && string(blob[:4]) != "PNP3") || fmt.Sprintf("PN-%X", blob[4:10]) != ref {
			fail(w, 400, "document")
			return
		}
		if envelope.Binding != "" {
			if !printerToken.MatchString(envelope.Binding) {
				fail(w, 400, "document")
				return
			}
			w.Header().Set("X-PayNPrint-Binding", envelope.Binding)
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Write(blob)
		return
	}
	var q portalQueue
	if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 512*1024)).Decode(&q) != nil || q.Name == "" || q.Jobs == nil || len(q.Jobs) > 500 {
		fail(w, 503, "offline")
		return
	}
	reply(w, 200, q)
}

var printerToken = regexp.MustCompile("^[a-f0-9]{64}$")
var orderToken = regexp.MustCompile("^PN-[A-F0-9]{12}$")

// Only capability and readiness flags leave the shop. No device names or ports.
func (s *Station) reportStatus(id string) (string, bool, bool, bool) {
	if !s.lock.TryLock() {
		return "busy", false, false, false
	}
	defer s.lock.Unlock()
	d, code := s.check(Plan{ID: id, Pages: 1, Copies: 1})
	switch code {
	case "ready":
		duplex := d.Duplex
		if duplex {
			if checker, ok := s.OS.(interface{ CanRender(Printer, Plan) bool }); ok {
				duplex = checker.CanRender(d, Plan{ID: id, Pages: 2, Copies: 1, Duplex: true})
			}
		}
		ink, both := d.Color, d.Color && duplex
		if checker, ok := s.OS.(interface{ CanRender(Printer, Plan) bool }); ok && ink {
			ink = checker.CanRender(d, Plan{ID: id, Pages: 1, Copies: 1, Color: true})
			both = ink && duplex && checker.CanRender(d, Plan{ID: id, Pages: 2, Copies: 1, Color: true, Duplex: true})
		}
		return "ready", duplex, ink, both
	case "offline", "missing", "spooler":
		return "offline", false, false, false
	case "busy":
		return "busy", false, false, false
	default:
		return "attention", false, false, false
	}
}
