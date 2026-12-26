package main

import (
	"bytes"
	"compress/gzip"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync/atomic"
	"time"
)

// No LAN listener exists until the operator selects one private interface.
// The guest listener never dispatches to the operator or device handlers.
type phoneNetwork struct {
	Name   string
	IP     string
	prefix netip.Prefix
}

func privateNetwork(p netip.Prefix) bool {
	a := p.Addr()
	if !a.Is4() || !a.IsPrivate() || p.Bits() >= 32 {
		return false
	}
	for _, network := range []string{"10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"} {
		v := netip.MustParsePrefix(network)
		if v.Contains(a) && v.Bits() <= p.Bits() {
			return true
		}
	}
	return false
}
func phoneNetworks() []phoneNetwork {
	var result = []phoneNetwork{}
	list, err := net.Interfaces()
	if err != nil {
		return result
	}
	for _, adapter := range list {
		if adapter.Flags&net.FlagUp == 0 || adapter.Flags&(net.FlagLoopback|net.FlagPointToPoint) != 0 {
			continue
		}
		addresses, err := adapter.Addrs()
		if err != nil {
			continue
		}
		for _, a := range addresses {
			p, err := netip.ParsePrefix(a.String())
			if err == nil && privateNetwork(p) {
				result = append(result, phoneNetwork{adapter.Name, p.Addr().String(), p.Masked()})
			}
		}
	}
	return result
}

type phoneSession struct {
	network          phoneNetwork
	host, claim, key string
	peer             netip.Addr
	server           *http.Server
	expires          time.Time
	timer            *time.Timer
	receiving        atomic.Bool
}

const claimTTL = 2 * time.Minute
const phoneTTL = 30 * time.Minute

// Give the paired tab a short window to receive the final status.
func (s *Station) closeAfterPickup(o *order) {
	p := s.phone
	if p != nil && !o.active() && same(p.key, o.guest) && p.expires.After(s.now().Add(30*time.Second)) {
		s.phoneDeadline(p, 30*time.Second)
	}
}
func (s *Station) stopPhone() {
	p := s.phone
	if p == nil {
		return
	}
	if p.key != "" {
		if o := s.orderForGuest(p.key); o != nil {
			o.unhold("releaseRevoked")
		}
	}
	s.phone = nil
	if p.timer != nil {
		p.timer.Stop()
	}
	delete(s.counter.invites, p.key)
	p.key = ""
	p.claim = ""
	if p.server != nil {
		p.server.Close()
	}
}
func (s *Station) startPhone(selected string) error {
	if s.phone != nil {
		return errors.New("active")
	}
	for _, n := range phoneNetworks() {
		if n.IP != selected {
			continue
		}
		ln, err := net.Listen("tcp4", net.JoinHostPort(n.IP, "0"))
		if err != nil {
			return err
		}
		s.servePhone(ln, n)
		return nil
	}
	return errors.New("address unavailable")
}
func (s *Station) servePhone(ln net.Listener, n phoneNetwork) {
	p := &phoneSession{network: n, host: ln.Addr().String(), claim: nonce()}
	p.server = &http.Server{Handler: s.phoneHandler(p), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 75 * time.Second, WriteTimeout: 90 * time.Second, IdleTimeout: 15 * time.Second, MaxHeaderBytes: 16384}
	s.phone = p
	s.phoneDeadline(p, claimTTL)
	go func() {
		err := p.server.Serve(ln)
		if err != http.ErrServerClosed {
			s.lock.Lock()
			defer s.lock.Unlock()
			if s.phone == p {
				s.stopPhone()
			}
		}
	}()
}
func (s *Station) phoneDeadline(p *phoneSession, ttl time.Duration) {
	p.expires = s.now().Add(ttl)
	if p.timer != nil {
		p.timer.Stop()
	}
	deadline := p.expires
	p.timer = time.AfterFunc(ttl, func() {
		s.lock.Lock()
		defer s.lock.Unlock()
		if s.phone == p && p.expires.Equal(deadline) {
			s.stopPhone()
		}
	})
}
func (s *Station) phoneControl(w http.ResponseWriter, r *http.Request, action string) {
	if action == "phone-networks" {
		reply(w, 200, map[string]any{"networks": phoneNetworks()})
		return
	}
	switch action {
	case "phone-start":
		if r.Header.Get("X-PayNPrint-Consent") != "test-files" || s.startPhone(r.Header.Get("X-PayNPrint-IP")) != nil {
			fail(w, 409, "phoneUnavailable")
			return
		}
	case "phone-stop":
		s.stopPhone()
	case "phone-state":
	default:
		fail(w, 404, "invalid")
		return
	}
	p := s.phone
	if p == nil {
		reply(w, 200, map[string]string{"mode": "off"})
		return
	}
	result := map[string]any{"address": p.network.IP, "remaining": int(p.expires.Sub(s.now()).Seconds() + 0.99)}
	if p.claim != "" {
		result["mode"] = "scan"
		result["url"] = "http://" + p.host + "/?phone#" + p.claim
	} else {
		result["mode"] = "connected"
		if o := s.orderForGuest(p.key); o != nil {
			result["order"] = o.ID
		}
	}
	reply(w, 200, result)
}

func (s *Station) phoneHandler(p *phoneSession) http.Handler {
	files := staticFiles()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		browserHeaders(w)
		remote, err := netip.ParseAddrPort(r.RemoteAddr)
		if err != nil || !p.network.prefix.Contains(remote.Addr().Unmap()) || r.Host != p.host {
			fail(w, 403, "access")
			return
		}
		path := r.URL.Path
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			// Only static UI assets, never directory listings or local API routes.
			if path != "/" && (!strings.HasPrefix(path, "/") || strings.HasSuffix(path, "/") || strings.Contains(path, "..") || strings.HasPrefix(path, "/device/") || strings.HasPrefix(path, "/counter/") || strings.HasPrefix(path, "/phone/")) {
				fail(w, 404, "invalid")
				return
			}
			files.ServeHTTP(w, r)
			return
		}
		if r.Method != http.MethodPost || r.Header.Get("Origin") != "http://"+p.host {
			fail(w, 403, "access")
			return
		}
		switch path {
		case "/phone/pair", "/phone/add", "/phone/status", "/phone/cancel", "/phone/request":
		default:
			fail(w, 404, "invalid")
			return
		}
		s.phoneAPI(w, r, p, remote.Addr().Unmap())
	})
}

func (s *Station) phoneAPI(w http.ResponseWriter, r *http.Request, p *phoneSession, addr netip.Addr) {
	key := r.Header.Get("X-PayNPrint-Key")
	if !s.lock.TryLock() {
		fail(w, 409, "occupied")
		return
	}
	locked := true
	defer func() {
		if locked {
			s.lock.Unlock()
		}
	}()
	s.purge()
	if p != s.phone || !s.now().Before(p.expires) {
		fail(w, 403, "inviteExpired")
		return
	}
	if r.URL.Path == "/phone/pair" {
		if !same(key, p.claim) || p.key != "" {
			fail(w, 403, "pairExpired")
			return
		}
		p.key = nonce()
		p.peer = addr
		p.claim = ""
		s.phoneDeadline(p, phoneTTL)
		if s.counter.invites == nil {
			s.counter.invites = map[string]time.Time{}
		}
		s.counter.invites[p.key] = p.expires
		reply(w, 200, map[string]string{"guest": p.key})
		return
	}
	if !same(key, p.key) || p.peer != addr {
		fail(w, 403, "pairExpired")
		return
	}
	action := strings.TrimPrefix(r.URL.Path, "/phone/")
	if action == "add" && s.orderForGuest(key) == nil {
		if !p.receiving.CompareAndSwap(false, true) {
			fail(w, 409, "occupied")
			return
		}
		defer p.receiving.Store(false)
		// A slow phone must never hold the printer/queue lock during transfer.
		locked = false
		s.lock.Unlock()
		data, err := readPhonePages(r)
		if err != nil {
			fail(w, 400, "invalid")
			return
		}
		defer clear(data)
		if !s.lock.TryLock() {
			fail(w, 409, "occupied")
			return
		}
		locked = true
		s.purge()
		if s.phone != p || !same(p.key, key) || !s.now().Before(p.expires) {
			fail(w, 403, "inviteExpired")
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(data))
		r.ContentLength = int64(len(data))
	}
	s.guestRequest(w, r, action, key)
}

// Bound the compressed input and require exactly one fixed-size raster per
// source page after decompression. No PDF parser runs inside the Go server.
func readPhonePages(r *http.Request) ([]byte, error) {
	invalid := errors.New("invalid phone upload")
	meta, err := base64.StdEncoding.DecodeString(r.Header.Get("X-PayNPrint-Plan"))
	var plan Plan
	if err != nil || len(meta) > 300 || json.Unmarshal(meta, &plan) != nil || !plan.valid() || plan.ID != "" || r.Header.Get("Content-Type") != "application/octet-stream" || r.Header.Get("X-PayNPrint-Consent") != "test-files" {
		return nil, invalid
	}
	size := int64(plan.Pages * pageBytes)
	if r.ContentLength <= 0 || r.ContentLength > size {
		return nil, invalid
	}
	var src io.Reader = io.LimitReader(r.Body, r.ContentLength)
	switch r.Header.Get("X-PayNPrint-Encoding") {
	case "gzip":
		z, err := gzip.NewReader(src)
		if err != nil {
			return nil, invalid
		}
		defer z.Close()
		src = z
	case "":
		if r.ContentLength != size {
			return nil, invalid
		}
	default:
		return nil, invalid
	}
	data := make([]byte, size)
	if _, err := io.ReadFull(src, data); err != nil {
		clear(data)
		return nil, invalid
	}
	var extra [1]byte
	if n, err := src.Read(extra[:]); n != 0 || err != io.EOF {
		clear(data)
		return nil, invalid
	}
	return data, nil
}
