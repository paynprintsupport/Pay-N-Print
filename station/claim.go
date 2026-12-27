package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"
)

// Called only after local operator approval. Never retry a lost reply. Only
// the scoped station key and immutable print settings go to the shop service.
func (s *Station) claimPaid(ctx context.Context, o *order, link string) bool {
	if !o.Protected || !o.Pass || !portalLink.MatchString(link) || !printerToken.MatchString(o.binding) || o.Amount < 50 || o.Amount > 200000 {
		return false
	}
	attempt := strings.ToUpper(nonce())
	sides := "single"
	if o.Duplex {
		sides = "double"
	}
	body, _ := json.Marshal(map[string]any{"action": "stationClaim", "link": link, "ref": o.ID, "binding": o.binding, "amount": o.Amount, "pages": o.Pages, "copies": o.Copies, "sides": sides, "color": o.Color, "attempt": attempt, "sync": true})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, portalOrigin+"/api/shops", bytes.NewReader(body))
	if err != nil {
		return false
	}
	req.Header.Set("Origin", portalOrigin)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-PnP-Shop", "1")
	client := http.Client{Timeout: 9 * time.Second, Transport: s.claimTransport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return false
	}
	var reply struct {
		Ref, Attempt    string
		Permitted, Sync bool
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, 4097))
	ok := err == nil && len(raw) <= 4096 && json.Unmarshal(raw, &reply) == nil && reply.Permitted && reply.Ref == o.ID && reply.Attempt == attempt
	if ok && reply.Sync {
		o.progress = &stationProgress{shop: link[:12], attempt: attempt}
	}
	return ok
}
