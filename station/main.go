package main

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"time"
)

//go:embed bundle
var assets embed.FS

const width, height = 1600, 2264
const pageBytes = width * height
const maxPages = 10

type Printer struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Driver string `json:"driver"`
	Status string `json:"status"`
	Duplex bool   `json:"duplex"`
	Color  bool   `json:"color,omitempty"`
}
type Plan struct {
	ID     string `json:"printer"`
	Pages  int    `json:"pages"`
	Copies int    `json:"copies"`
	Duplex bool   `json:"duplex"`
	Color  bool   `json:"color,omitempty"`
}

func (p Plan) stride() int {
	if p.Color {
		return 3 * pageBytes
	}
	return pageBytes
}
func (p Plan) byteCount() int { return p.Pages * p.stride() }
func (p Plan) inkName() string {
	if p.Color {
		return "Colour / కలర్"
	}
	return "Black and white / నలుపు తెలుపు"
}
func (p Plan) sheets() int {
	if p.Duplex {
		return (p.Pages + 1) / 2 * p.Copies
	}
	return p.Pages * p.Copies
}
func (p Plan) valid() bool {
	return (!p.Color || p.Pages <= 6) && len(p.ID) <= 64 && p.Pages >= 1 && p.Pages <= maxPages && p.Copies >= 1 && p.Copies <= 3 && p.Pages*p.Copies <= maxPages
}

type System interface {
	Printers() ([]Printer, error)
	Confirm(Printer, Plan) bool
	Print(Printer, Plan, []byte, string) (int, error)
}
type Station struct {
	claimTransport http.RoundTripper
	Host, Key      string
	OS             System
	lock           sync.Mutex
	counter        counter
	inbox          *stationInbox
	manual         *jobWatch
	readers        chan struct{}
	phone          *phoneSession
	ticket         string
	expires        time.Time
	digest         [32]byte
	now            func() time.Time
}

func nonce() string { b := make([]byte, 32); rand.Read(b); return hex.EncodeToString(b) }
func same(a, b string) bool {
	return len(a) == 64 && subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}
func displayID(name, driver, port string) string {
	sum := sha256.Sum256([]byte(name + "\x00" + driver + "\x00" + port))
	return hex.EncodeToString(sum[:])
}
func statusCode(name, driver, port string, attrs, status, jobs uint32) string {
	// Detect known virtual destinations, not the printer manufacturer. XPS,
	// IPP and class drivers can all drive a real printer.
	upper := strings.ToUpper(name + " " + driver)
	for _, v := range []string{"PDF", "ONENOTE", "FAX", "XPS DOCUMENT WRITER", "DOCUMENT WRITER", "VIRTUAL", "PRINT TO FILE", "PRINT TO XPS"} {
		if strings.Contains(upper, v) {
			return "virtual"
		}
	}
	if attrs&0x4000 != 0 {
		return "virtual"
	} // PRINTER_ATTRIBUTE_FAX
	for _, raw := range strings.Split(port, ",") {
		p := strings.ToUpper(strings.TrimSpace(raw))
		if p == "" || strings.Contains(p, "FILE:") || strings.Contains(p, "PORTPROMPT:") ||
			strings.HasPrefix(p, "NUL") || strings.HasPrefix(p, "XPSPORT") ||
			strings.HasPrefix(p, "SHRFAX") || strings.Contains(p, "PDF") || strings.Contains(p, "ONENOTE") {
			return "virtual"
		}
	}
	if strings.TrimSpace(driver) == "" || strings.TrimSpace(name) == "" {
		return "driverMissing"
	}
	if strings.EqualFold(strings.TrimSpace(driver), "Generic / Text Only") {
		return "settings"
	}
	if attrs&0x400 != 0 || status&0x80 != 0 {
		return "offline"
	}
	if status&1 != 0 {
		return "paused"
	}
	if status&0x18 != 0 {
		return "paper"
	}
	if jobs > 0 {
		return "busy"
	}
	// Power-save and low-toner are informational without an error flag.
	if status&^uint32(0x01000000|0x00020000) != 0 {
		return "attention"
	}
	return "ready"
}
func (s *Station) check(p Plan) (Printer, string) {
	if p.ID == "" {
		return Printer{}, "none"
	}
	printers, err := s.OS.Printers()
	if err != nil {
		return Printer{}, "spooler"
	}
	for _, d := range printers {
		if d.ID != p.ID {
			continue
		}
		if d.Status != "ready" {
			return d, d.Status
		}
		if p.Color && !d.Color {
			return d, "noColor"
		}
		if p.Duplex && !d.Duplex {
			return d, "simplex"
		}
		// Validate the requested job against the selected driver before
		// issuing a ticket. This never starts a spool job.
		if check, ok := s.OS.(interface{ CanRender(Printer, Plan) bool }); ok && !check.CanRender(d, p) {
			return d, "settings"
		}
		return d, "ready"
	}
	return Printer{}, "missing"
}
func reply(w http.ResponseWriter, code int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(value)
}
func fail(w http.ResponseWriter, code int, reason string) {
	reply(w, code, map[string]string{"error": reason})
}
func (s *Station) api(w http.ResponseWriter, r *http.Request) {
	counterAPI := strings.HasPrefix(r.URL.Path, "/counter/")
	if r.Method != "POST" || r.Header.Get("Origin") != "http://"+s.Host || (!counterAPI && !same(s.Key, r.Header.Get("X-PayNPrint-Key"))) {
		fail(w, 403, "access")
		return
	}
	// External I/O never holds the printer lock. The immutable receiver accepts operator calls only.
	if r.URL.Path == "/device/network" || r.URL.Path == "/device/signal" || r.URL.Path == "/device/document" {
		s.portalRequest(w, r, nil)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/device/inbox-") {
		s.inboxRequest(w, r)
		return
	}
	if !s.lock.TryLock() {
		fail(w, 409, "occupied")
		return
	}
	defer s.lock.Unlock()
	s.purge()
	if counterAPI {
		s.counterRequest(w, r)
		return
	}
	if r.URL.Path == "/device/list" {
		p, err := s.OS.Printers()
		if err != nil {
			fail(w, 503, "spooler")
			return
		}
		if p == nil {
			p = []Printer{}
		}
		reply(w, 200, map[string]any{"printers": p})
		return
	}
	if r.URL.Path == "/device/dispatch" {
		s.dispatch(w, r)
		return
	}
	if s.paperHeld() {
		fail(w, 409, "releaseActive")
		return
	}
	if r.URL.Path != "/device/check" && r.URL.Path != "/device/print" && r.URL.Path != "/device/authorize" {
		fail(w, 404, "invalid")
		return
	}
	meta, err := base64.StdEncoding.DecodeString(r.Header.Get("X-PayNPrint-Plan"))
	var p Plan
	if err != nil || len(meta) > 300 || json.Unmarshal(meta, &p) != nil || !p.valid() || r.Header.Get("Content-Type") != "application/octet-stream" || r.ContentLength != int64(p.byteCount()) {
		fail(w, 400, "invalid")
		return
	}
	data := make([]byte, p.byteCount())
	defer clear(data)
	if _, err := io.ReadFull(r.Body, data); err != nil {
		fail(w, 400, "invalid")
		return
	}
	orderID := r.Header.Get("X-PayNPrint-Order")
	queued := s.findOrder(orderID)
	if orderID != "" && !queued.matches(p, data) {
		fail(w, 409, "changed")
		return
	}
	hash := sha256.New()
	hash.Write([]byte(orderID))
	hash.Write([]byte{0})
	hash.Write(meta)
	hash.Write(data)
	sum := hash.Sum(nil)
	if r.URL.Path == "/device/check" {
		d, status := s.check(p)
		s.ticket = ""
		if status == "ready" && d.ID != "" {
			s.ticket = nonce()
			s.expires = s.now().Add(5 * time.Minute)
			copy(s.digest[:], sum)
		}
		reply(w, 200, map[string]any{"ticket": s.ticket, "status": status, "sheets": p.sheets()})
		return
	}
	if !same(s.ticket, r.Header.Get("X-PayNPrint-Ticket")) || !s.now().Before(s.expires) || !bytes.Equal(s.digest[:], sum) {
		fail(w, 409, "expired")
		return
	}
	// Consume before any interaction with Windows, even on an uncertain result.
	s.ticket = ""
	d, status := s.check(p)
	if status != "ready" {
		fail(w, 409, status)
		return
	}
	if r.URL.Path == "/device/authorize" {
		s.authorize(w, queued, d, p)
		return
	}
	if queued != nil && queued.Protected && !portalLink.MatchString(r.Header.Get("X-PayNPrint-Agent")) {
		fail(w, 409, "paymentHeld")
		return
	}
	if !s.OS.Confirm(d, p) {
		fail(w, 409, "cancelled")
		return
	}
	d, status = s.check(p)
	if status != "ready" {
		fail(w, 409, status)
		return
	}
	if queued != nil {
		if !s.now().Before(queued.expires) {
			fail(w, 409, "changed")
			return
		}
		if queued.Protected {
			if !s.claimPaid(r.Context(), queued, r.Header.Get("X-PayNPrint-Agent")) {
				fail(w, 409, "paymentHeld")
				return
			}
			// Once claimed, a changed printer or a disconnected client means manual review.
			d, status = s.check(p)
			if status != "ready" || r.Context().Err() != nil || !s.now().Before(queued.expires) {
				queued.finish("review", s.now())
				s.recordProgress(queued, "review")
				fail(w, 409, "review")
				return
			}
		}
		// Hold the order before calling the driver. An unknown outcome cannot
		// return it to the queue, even if the HTTP client disconnects.
		queued.finish("review", s.now())
	}
	title := spoolTitle()
	job, err := s.OS.Print(d, p, data, title)
	if err != nil || job <= 0 {
		if queued != nil {
			s.recordProgress(queued, "review")
		}
		fail(w, 500, "review")
		return
	}
	if queued != nil {
		queued.Job = job
		queued.Queue = s.observe(d, job, title)
		queued.finish("submitted", s.now())
	}
	var watch *jobWatch
	if queued == nil {
		watch = s.observe(d, job, title)
		watch.ref = nonce()
		s.manual = watch
	} else {
		watch = queued.Queue
	}
	reply(w, 200, map[string]any{"status": "submitted", "job": job, "sheets": p.sheets(), "queue": watch, "watch": watch.ref})
}
func browserHeaders(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self' blob:; img-src 'self' data: blob:; font-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'")
}
func staticFiles() http.Handler {
	root, _ := fs.Sub(assets, "bundle")
	files := http.FileServer(http.FS(root))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, ".mjs") {
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		}
		if strings.HasSuffix(r.URL.Path, ".wasm") {
			w.Header().Set("Content-Type", "application/wasm")
		}
		files.ServeHTTP(w, r)
	})
}

func (s *Station) handler() http.Handler {
	files := staticFiles()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		browserHeaders(w)
		if r.Host != s.Host {
			fail(w, 403, "access")
			return
		}
		if strings.HasPrefix(r.URL.Path, "/device/") || strings.HasPrefix(r.URL.Path, "/counter/") {
			s.api(w, r)
			return
		}
		if r.Method != "GET" && r.Method != "HEAD" {
			fail(w, 405, "method")
			return
		}
		files.ServeHTTP(w, r)
	})
}
func main() {
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		fmt.Println("Cannot start the local print station.")
		return
	}
	s := &Station{Host: listener.Addr().String(), Key: nonce(), OS: native{}, now: time.Now}
	s.inbox = newInbox(os.Getenv("PNP_STATION_ORIGIN"), os.Getenv("PNP_STATION_TOKEN"))
	os.Unsetenv("PNP_STATION_TOKEN")
	url := "http://" + s.Host + "/#" + s.Key
	server := http.Server{Handler: s.handler(), ReadHeaderTimeout: 6 * time.Second, ReadTimeout: 45 * time.Second, IdleTimeout: 45 * time.Second, MaxHeaderBytes: 16384}
	fmt.Println("PayNPrint  |  Windows print station  |  2.6 pilot")
	fmt.Println("Phone access starts off. Keep this window open. Press Ctrl+C to exit when the printer is idle.")
	fmt.Println("If the browser does not open, paste this private address into Edge on this computer:")
	fmt.Println(url)
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt)
	go func() { <-stop; server.Close() }()
	go func() {
		tick := time.NewTicker(15 * time.Second)
		defer tick.Stop()
		for range tick.C {
			if s.lock.TryLock() {
				s.purge()
				s.lock.Unlock()
			}
		}
	}()
	openBrowser(url)
	if err := server.Serve(listener); err != http.ErrServerClosed {
		fmt.Println("Local server stopped. Review the print queue if a job was active.")
	}
}
