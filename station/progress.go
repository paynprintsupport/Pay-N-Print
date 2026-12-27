package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"time"
)

// Status-only outbox for an authorized online print. The shop key, pickup
// PIN, document and printer identifiers are never part of an update.
type stationProgress struct {
	shop, attempt, last string
	events              []string
	pending             <-chan string
	retries             int
	next                time.Time
	blocked             bool
}
type syncRow struct {
	Ref    string `json:"ref"`
	Event  string `json:"event"`
	Status string `json:"status"`
}

func (p *stationProgress) row(ref string) syncRow {
	r := syncRow{ref, p.last, "synced"}
	if len(p.events) > 0 {
		r.Event = p.events[0]
		switch {
		case p.blocked:
			r.Status = "manual"
		case p.retries >= 4:
			r.Status = "retry"
		case p.retries > 0:
			r.Status = "delayed"
		default:
			r.Status = "sending"
		}
	}
	return r
}

// Called with the local counter locked, only following a local transition.
func (s *Station) recordProgress(o *order, event string) {
	if !o.Protected || o.progress == nil {
		return
	}
	p := o.progress
	if p.last == event {
		return
	}
	for _, queued := range p.events {
		if queued == event {
			return
		}
	}
	p.events = append(p.events, event)
	s.flushProgress(o)
}

// Poll the previous result without blocking the Windows driver or operator.
// An ambiguous reply may retry the same idempotent status, never the print.
func (s *Station) flushProgress(o *order) {
	p := o.progress
	if p == nil || p.blocked || len(p.events) == 0 {
		return
	}
	now := s.now()
	if p.pending != nil {
		select {
		case state := <-p.pending:
			p.pending = nil
			switch state {
			case "ok":
				p.last = p.events[0]
				p.events = p.events[1:]
				p.retries = 0
				p.next = time.Time{}
				if p.last == "collected" {
					p.attempt = ""
				}
			case "manual":
				p.blocked = true
				p.attempt = ""
			default:
				p.retries++
				p.next = now.Add(time.Duration(1<<p.retries) * 2 * time.Second)
			}
		default:
			return
		}
	}
	if p.blocked || p.retries >= 4 || len(p.events) == 0 || now.Before(p.next) || !now.Before(o.expires) {
		return
	}
	event := p.events[0]
	sheets := (Plan{Pages: o.Pages, Copies: o.Copies, Duplex: o.Duplex}).sheets()
	payload, _ := json.Marshal(map[string]any{"action": "stationUpdate", "id": p.shop, "ref": o.ID, "attempt": p.attempt, "event": event, "sheets": sheets})
	ch := make(chan string, 1)
	p.pending = ch
	go func(transport http.RoundTripper, ref string) {
		ch <- sendProgress(transport, payload, ref, event)
	}(s.claimTransport, o.ID)
}

func sendProgress(transport http.RoundTripper, payload []byte, ref, event string) string {
	req, err := http.NewRequest(http.MethodPost, portalOrigin+"/api/shops", bytes.NewReader(payload))
	if err != nil {
		return "manual"
	}
	req.Header.Set("Origin", portalOrigin)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-PnP-Shop", "1")
	client := http.Client{Transport: transport, Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return "retry"
	}
	defer res.Body.Close()
	if res.StatusCode == 409 || res.StatusCode == 429 || res.StatusCode >= 500 {
		return "retry"
	}
	if res.StatusCode != 200 {
		return "manual"
	}
	var ack struct {
		Ref, Event string
		Recorded   bool
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, 1025))
	if err != nil || len(raw) > 1024 || json.Unmarshal(raw, &ack) != nil || !ack.Recorded || ack.Ref != ref || ack.Event != event {
		return "retry"
	}
	return "ok"
}
