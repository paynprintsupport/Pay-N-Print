package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

// The inbox has no reference to a printer or the local print queue.
type stationInbox struct {
	endpoint, token string
	client          *http.Client
}
type inboxJob struct {
	ID        string `json:"id"`
	Pages     int    `json:"pages"`
	Copies    int    `json:"copies"`
	Sides     string `json:"sides"`
	Sheets    int    `json:"sheets"`
	Amount    int    `json:"amount"`
	PDF       string `json:"pdf"`
	Hash      string `json:"hash"`
	Remaining int    `json:"remaining"`
}

var inboxID = regexp.MustCompile("^[a-f0-9]{32}$")
var inboxError = errors.New("inbox unavailable")

func newInbox(origin, token string) *stationInbox {
	if origin == "" && token == "" {
		return nil
	}
	disabled := &stationInbox{}
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" || u.User != nil || u.Opaque != "" || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || u.RawPath != "" || (u.Path != "" && u.Path != "/") || !regexp.MustCompile("^[A-Za-z0-9_-]{32,256}$").MatchString(token) {
		return disabled
	}
	hostname := strings.ToLower(strings.TrimSuffix(u.Hostname(), "."))
	if hostname == "" || hostname == "paynprint.shop" || strings.HasSuffix(hostname, ".paynprint.shop") || hostname == "pay-n-print.vercel.app" {
		return disabled
	}
	if u.Scheme != "https" && !(u.Scheme == "http" && hostname == "127.0.0.1" && u.Hostname() == hostname && u.Port() != "") {
		return disabled
	}
	u.Path = "/api/pilot"
	return &stationInbox{endpoint: u.String(), token: token, client: &http.Client{Timeout: 18 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}
func (j *inboxJob) valid() bool {
	p := Plan{Pages: j.Pages, Copies: j.Copies, Duplex: j.Sides == "double"}
	if !inboxID.MatchString(j.ID) || !p.valid() || (!p.Duplex && j.Sides != "single") || j.Sheets != p.sheets() || j.Amount != 200*p.Pages*p.Copies || j.Remaining <= 0 || j.Remaining > 600000 {
		return false
	}
	raw, err := base64.StdEncoding.Strict().DecodeString(j.PDF)
	defer clear(raw)
	if err != nil || len(raw) > 512*1024 || !bytes.HasPrefix(raw, []byte("%PDF-")) {
		return false
	}
	sum := sha256.Sum256(raw)
	return j.Hash == hex.EncodeToString(sum[:])
}
func (box *stationInbox) call(ctx context.Context, session, id string) (any, error) {
	if box == nil || box.client == nil || !inboxID.MatchString(session) || (id != "" && !inboxID.MatchString(id)) {
		return nil, inboxError
	}
	action := "stationNext"
	if id != "" {
		action = "stationDone"
	}
	data, _ := json.Marshal(map[string]string{"action": action, "session": session, "id": id})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, box.endpoint, bytes.NewReader(data))
	if err != nil {
		return nil, inboxError
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-PnP-Station", box.token)
	res, err := box.client.Do(req)
	if err != nil {
		return nil, inboxError
	}
	defer res.Body.Close()
	if res.StatusCode != 200 || !strings.HasPrefix(res.Header.Get("Content-Type"), "application/json") {
		return nil, inboxError
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, 710001))
	defer clear(raw)
	if err != nil || len(raw) > 710000 {
		return nil, inboxError
	}
	if id != "" {
		var done struct {
			ID    string `json:"id"`
			State string `json:"state"`
		}
		if json.Unmarshal(raw, &done) != nil || done.ID != id || (done.State != "simulated" && done.State != "collected") {
			return nil, inboxError
		}
		return done, nil
	}
	var result struct {
		Job *inboxJob `json:"job"`
	}
	if json.Unmarshal(raw, &result) != nil || (result.Job != nil && !result.Job.valid()) {
		return nil, inboxError
	}
	return result, nil
}

func (s *Station) inboxRequest(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/device/inbox-mode" {
		mode := "demo"
		if s.inbox != nil {
			mode = "station"
			if s.inbox.client == nil {
				mode = "disabled"
			}
		}
		reply(w, 200, map[string]string{"mode": mode})
		return
	}
	id := r.Header.Get("X-PnP-Review")
	if r.URL.Path != "/device/inbox-next" && r.URL.Path != "/device/inbox-done" || (id != "") != (r.URL.Path == "/device/inbox-done") {
		fail(w, 400, "invalid")
		return
	}
	result, err := s.inbox.call(r.Context(), r.Header.Get("X-PnP-Session"), id)
	if err != nil {
		fail(w, 503, "inbox")
		return
	}
	reply(w, 200, result)
}
