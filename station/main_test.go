package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"
)

type fakeDevice struct {
	printer                    Printer
	yes, fail, disconnect, jam bool
	prompts, sent              int
}

func (d *fakeDevice) Printers() ([]Printer, error) {
	if d.disconnect {
		return nil, errors.New("no spooler")
	}
	return []Printer{d.printer}, nil
}
func (d *fakeDevice) Confirm(_ Printer, _ Plan) bool {
	d.prompts++
	if d.jam {
		d.printer.Status = "paper"
	}
	return d.yes
}
func (d *fakeDevice) Print(_ Printer, _ Plan, _ []byte, _ string) (int, error) {
	d.sent++
	if d.fail {
		return 0, errors.New("spooler failed")
	}
	return 22, nil
}

type fixture struct {
	*Station
	device *fakeDevice
	p      Plan
	raw    []byte
}

func setup() *fixture {
	d := &fakeDevice{printer: Printer{ID: "local", Name: "Canon", Driver: "Canon MF4100", Status: "ready", Duplex: true}, yes: true}
	return &fixture{&Station{Host: "127.0.0.1:9210", Key: nonce(), OS: d, now: time.Now}, d, Plan{"local", 1, 1, false, false}, make([]byte, pageBytes)}
}

type result struct {
	Status, Error, Ticket string
	Job, Sheets           int
}

func (f *fixture) request(t *testing.T, action, ticket string) result {
	t.Helper()
	meta, _ := json.Marshal(f.p)
	r := httptest.NewRequest("POST", "http://"+f.Host+"/device/"+action, bytes.NewReader(f.raw))
	r.Header.Set("Origin", "http://"+f.Host)
	r.Header.Set("Content-Type", "application/octet-stream")
	r.Header.Set("X-PayNPrint-Key", f.Key)
	r.Header.Set("X-PayNPrint-Plan", base64.StdEncoding.EncodeToString(meta))
	r.Header.Set("X-PayNPrint-Ticket", ticket)
	w := httptest.NewRecorder()
	f.handler().ServeHTTP(w, r)
	var got result
	if json.Unmarshal(w.Body.Bytes(), &got) != nil {
		t.Fatal("bad response")
	}
	return got
}
func TestLocalAccess(t *testing.T) {
	f := setup()
	for _, v := range []struct {
		host, origin, key, method string
		want                      int
	}{
		{f.Host, "http://" + f.Host, f.Key, "POST", 200},
		{f.Host, "http://" + f.Host, f.Key, "GET", 403},
		{f.Host, "http://" + f.Host, nonce(), "POST", 403},
		{f.Host, "https://example.org", f.Key, "POST", 403},
		{"another.test", "http://" + f.Host, f.Key, "POST", 403},
		{f.Host, "", f.Key, "POST", 403},
	} {
		r := httptest.NewRequest(v.method, "http://"+v.host+"/device/list", nil)
		r.Header.Set("Origin", v.origin)
		r.Header.Set("X-PayNPrint-Key", v.key)
		w := httptest.NewRecorder()
		f.handler().ServeHTTP(w, r)
		if w.Code != v.want || w.Header().Get("Cache-Control") != "no-store" || strings.Contains(w.Body.String(), f.Key) {
			t.Fatal("access guard")
		}
	}
}
func TestReviewAndSubmitOnce(t *testing.T) {
	f := setup()
	if f.request(t, "print", "").Error != "expired" {
		t.Fatal("printed without check")
	}
	ticket := f.request(t, "check", "").Ticket
	if len(ticket) != 64 || f.device.sent != 0 || f.device.prompts != 0 {
		t.Fatal("check side effect")
	}
	got := f.request(t, "print", ticket)
	if got.Status != "submitted" || got.Job != 22 || got.Sheets != 1 {
		t.Fatal(got.Status)
	}
	if f.request(t, "print", ticket).Error != "expired" || f.device.sent != 1 || f.device.prompts != 1 {
		t.Fatal("replay")
	}
}
func TestFailedOrCancelled(t *testing.T) {
	for _, test := range []struct {
		expected string
		change   func(*fixture)
		calls    int
	}{
		{"cancelled", func(f *fixture) { f.device.yes = false }, 0},
		{"paper", func(f *fixture) { f.device.jam = true }, 0},
		{"review", func(f *fixture) { f.device.fail = true }, 1},
		{"spooler", func(f *fixture) { f.device.disconnect = true }, 0},
		{"busy", func(f *fixture) { f.device.printer.Status = "busy" }, 0},
		{"missing", func(f *fixture) { f.device.printer.ID = "new" }, 0},
	} {
		f := setup()
		key := f.request(t, "check", "").Ticket
		test.change(f)
		if got := f.request(t, "print", key); got.Error != test.expected {
			t.Fatalf("expected %s got %s", test.expected, got.Error)
		}
		if f.request(t, "print", key).Error != "expired" || f.device.sent != test.calls {
			t.Fatal("unsafe retry")
		}
	}
}
func TestApprovalIntegrity(t *testing.T) {
	f := setup()
	key := f.request(t, "check", "").Ticket
	ensure := func() {
		t.Helper()
		if f.request(t, "print", key).Error != "expired" || f.device.prompts != 0 || f.device.sent != 0 {
			t.Fatal("ticket not bound to reviewed job")
		}
	}
	f.raw[0] = 1
	ensure()
	f.raw[0] = 0
	f.p.Copies = 2
	ensure()
	f.p.Copies = 1
	f.p.Duplex = true
	ensure()
	f.p.Duplex = false
	f.p.ID = "other"
	ensure()
	f.p.ID = "local"
	f.request(t, "check", "")
	ensure()
	key = f.request(t, "check", "").Ticket
	f.now = func() time.Time { return f.expires }
	ensure()
}
func TestInvalidJobs(t *testing.T) {
	f := setup()
	for _, p := range []Plan{{"local", 0, 1, false, false}, {"local", 1, 0, false, false}, {"local", 4, 3, false, false}, {"local", 1, 4, true, false}, {"local", 11, 1, false, false}, {"local", 2, 1, false, false}} {
		f.p = p
		if f.request(t, "check", "").Error != "invalid" {
			t.Fatal("accepted bad plan or incomplete payload")
		}
	}
	f.p = Plan{"local", 1, 1, true, false}
	f.device.printer.Duplex = false
	if got := f.request(t, "check", ""); got.Status != "simplex" || got.Ticket != "" {
		t.Fatal("unsupported duplex")
	}
	f.p.ID = ""
	if got := f.request(t, "check", ""); got.Status != "none" || got.Ticket != "" {
		t.Fatal("silent default printer")
	}
	f.lock.Lock()
	defer f.lock.Unlock()
	if f.request(t, "check", "").Error != "occupied" {
		t.Fatal("parallel jobs")
	}
}
func TestDriverAndStatus(t *testing.T) {
	for _, v := range []struct {
		driver, port        string
		attrs, status, jobs uint32
		want                string
	}{
		{"Canon MF4100 Series UFRII LT", "USB001", 0, 0, 0, "ready"},
		{"Canon MF4150", "FILE:", 0, 0, 0, "virtual"},
		{"Microsoft Print to PDF", "USB001", 0, 0, 0, "virtual"},
		{"Canon MF4150 Fax", "USB001", 0, 0, 0, "virtual"},
		{"Other", "USB001", 0, 0, 0, "ready"},
		{"Canon MF4150", "USB001", 0, 1, 0, "paused"},
		{"Canon MF4150", "USB001", 0, 8, 0, "paper"},
		{"Canon MF4150", "USB001", 0, 128, 0, "offline"},
		{"Canon MF4150", "USB001", 1024, 0, 0, "offline"},
		{"Canon MF4150", "USB001", 0, 0, 1, "busy"},
		{"Canon MF4150", "USB001", 0, 2, 0, "attention"},
	} {
		if got := statusCode("Canon MF4150", v.driver, v.port, v.attrs, v.status, v.jobs); got != v.want {
			t.Fatalf("want %s got %s", v.want, got)
		}
	}
}
func TestCopyOrder(t *testing.T) {
	for _, v := range []struct {
		p      Plan
		seq    []int
		sheets int
	}{
		{Plan{"", 3, 2, true, false}, []int{0, 1, 2, -1, 0, 1, 2}, 4},
		{Plan{"", 2, 2, true, false}, []int{0, 1, 0, 1}, 2},
		{Plan{"", 1, 3, true, false}, []int{0, -1, 0, -1, 0}, 3},
		{Plan{"", 2, 2, false, false}, []int{0, 1, 0, 1}, 4},
	} {
		if !slices.Equal(v.p.sequence(), v.seq) || v.p.sheets() != v.sheets {
			t.Fatal("copies overlap")
		}
	}
}
func TestDriverSettings(t *testing.T) {
	b := make([]byte, 240)
	if prepareMode(b, true) {
		t.Fatal("bad driver settings")
	}
	le.PutUint16(b[68:], 220)
	le.PutUint16(b[70:], 20)
	le.PutUint32(b[72:], formName|paperWidth|paperLength|scale|color|duplex)
	b[239] = 17
	if !prepareMode(b, true) || !acceptsMode(b, true) || acceptsMode(b, false) || b[239] != 17 || le.Uint32(b[72:])&(paperLength|paperWidth|formName) != 0 {
		t.Fatal("duplex mode")
	}
	if !prepareMode(b, false) || !acceptsMode(b, false) || acceptsMode(b, true) {
		t.Fatal("single mode")
	}
	for _, n := range []int{76, 78, 84, 86, 94} {
		b[n]++
		if acceptsMode(b, false) {
			t.Fatal("accepted driver override")
		}
		b[n]--
	}
	if validMode(b[:239]) {
		t.Fatal("truncated driver settings")
	}
}
