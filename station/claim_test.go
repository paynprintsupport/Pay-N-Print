package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPaidPassAuthorization(t *testing.T) {
	for _, mode := range []string{"accepted", "declined", "no_key", "held", "disconnect", "redirect", "stale", "wrong_ref", "jam", "driver_error"} {
		t.Run(mode, func(t *testing.T) {
			f := setup()
			binding := nonce()
			link := strings.Repeat("B", 12) + "." + strings.ToUpper(nonce())
			if mode == "no_key" {
				link = ""
			}
			send := func(path, ticket string) *httptest.ResponseRecorder {
				plan, _ := json.Marshal(f.p)
				r := httptest.NewRequest("POST", "http://"+f.Host+path, bytes.NewReader(f.raw))
				r.Header.Set("Origin", "http://"+f.Host)
				r.Header.Set("X-PayNPrint-Key", f.Key)
				r.Header.Set("Content-Type", "application/octet-stream")
				r.Header.Set("X-PayNPrint-Plan", base64.StdEncoding.EncodeToString(plan))
				if path == "/counter/import-pass" {
					r.Header.Set("X-PayNPrint-Pass", passRef)
					r.Header.Set("X-PayNPrint-Verifier", nonce())
					r.Header.Set("X-PayNPrint-Binding", binding)
					r.Header.Set("X-PayNPrint-Amount", "350")
				} else {
					r.Header.Set("X-PayNPrint-Order", passRef)
					r.Header.Set("X-PayNPrint-Ticket", ticket)
					r.Header.Set("X-PayNPrint-Agent", link)
				}
				w := httptest.NewRecorder()
				f.handler().ServeHTTP(w, r)
				return w
			}
			f.p.ID = ""
			if mode == "accepted" {
				good := binding
				binding = ""
				if send("/counter/import-pass", "").Code != 400 {
					t.Fatal("missing binding")
				}
				binding = good
			}
			w := send("/counter/import-pass", "")
			if w.Code != 200 || !strings.Contains(w.Body.String(), `"protected":true`) || strings.Contains(w.Body.String(), binding) {
				t.Fatal("import")
			}
			f.post(t, "counter/simulate", f.Key, passRef, "", "", 409)
			f.post(t, "counter/practice", f.Key, passRef, "", "", 409)
			f.p.ID = "local"
			f.device.yes = mode != "declined"
			f.device.fail = mode == "driver_error"
			calls := 0
			f.claimTransport = portalTransport(func(r *http.Request) (*http.Response, error) {
				calls++
				if f.device.prompts != 1 || f.device.sent != 0 || r.Method != "POST" || r.URL.String() != portalOrigin+"/api/shops" || r.Header.Get("Origin") != portalOrigin || r.Header.Get("X-PnP-Shop") != "1" {
					t.Fatal("wrong destination or order")
				}
				var m map[string]any
				if json.NewDecoder(r.Body).Decode(&m) != nil || len(m) != 11 || m["sync"] != true || m["color"] != false || m["action"] != "stationClaim" || m["ref"] != passRef || m["link"] != link || m["binding"] != binding || m["amount"] != float64(350) || m["sides"] != "single" || m["copies"] != float64(1) || m["pages"] != float64(1) {
					t.Fatal("claim body")
				}
				res := &http.Response{StatusCode: 200, Header: http.Header{}}
				switch mode {
				case "disconnect":
					return nil, errors.New("lost reply")
				case "redirect":
					res.StatusCode = 307
					res.Header.Set("Location", "https://example.org")
				case "stale":
					m["attempt"] = nonce()
				case "wrong_ref":
					m["ref"] = "PN-000000000000"
				case "jam":
					f.device.printer.Status = "paper"
				}
				reply, _ := json.Marshal(map[string]any{"ref": m["ref"], "attempt": m["attempt"], "permitted": mode != "held"})
				res.Body = io.NopCloser(bytes.NewReader(reply))
				return res, nil
			})
			var check result
			if json.Unmarshal(send("/device/check", "").Body.Bytes(), &check) != nil || check.Ticket == "" {
				t.Fatal("check")
			}
			w = send("/device/print", check.Ticket)
			if (w.Code == 200) != (mode == "accepted") {
				t.Fatalf("unexpected result %d", w.Code)
			}
			if send("/device/print", check.Ticket).Code == 200 {
				t.Fatal("ticket replay")
			}
			wantClaims, wantPrints := 1, 0
			if mode == "declined" || mode == "no_key" {
				wantClaims = 0
			}
			if mode == "accepted" || mode == "driver_error" {
				wantPrints = 1
			}
			if calls != wantClaims || f.device.sent != wantPrints {
				t.Fatalf("claims=%d prints=%d", calls, f.device.sent)
			}
			if (mode == "driver_error" || mode == "jam") && f.findOrder(passRef).State != "review" {
				t.Fatal("held for review")
			}
		})
	}
}
