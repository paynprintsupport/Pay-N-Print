package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"time"
)

const portalOrigin = "https://www.paynprint.shop"

var portalLink = regexp.MustCompile("^[A-F0-9]{12}[.][A-F0-9]{64}$")

// The dashboard connection has no access to print authorization, local files or the printer.
type portalQueue struct {
	Name  string `json:"name"`
	Until int64  `json:"until"`
	Jobs  []struct {
		Ref     string `json:"ref"`
		Pages   int    `json:"pages"`
		Copies  int    `json:"copies"`
		Sides   string `json:"sides"`
		Status  string `json:"status"`
		Receipt string `json:"receipt"`
		Amount  int    `json:"amount"`
	} `json:"jobs"`
}

func portalRequest(w http.ResponseWriter, r *http.Request, transport http.RoundTripper) {
	link, err := io.ReadAll(io.LimitReader(r.Body, 78))
	if err != nil || !portalLink.Match(link) {
		fail(w, 400, "link")
		return
	}
	body, _ := json.Marshal(map[string]string{"action": "stationJobs", "link": string(link)})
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
	var q portalQueue
	if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 512*1024)).Decode(&q) != nil || q.Name == "" || q.Jobs == nil || len(q.Jobs) > 500 {
		fail(w, 503, "offline")
		return
	}
	reply(w, 200, q)
}
