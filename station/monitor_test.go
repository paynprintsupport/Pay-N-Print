package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

type spoolStub struct {
	*fakeDevice
	samples   chan string
	name, tag string
}

func (d *spoolStub) Print(p Printer, plan Plan, b []byte, title string) (int, error) {
	d.name, d.tag = p.Name, title
	return d.fakeDevice.Print(p, plan, b, title)
}
func (d *spoolStub) JobState(name string, id int, title string) string {
	if id != 22 || name != d.name || title != d.tag || title == "" {
		return "mismatch"
	}
	return <-d.samples
}
func startWatch(t *testing.T, auto bool) (*fixture, *spoolStub, *order, string, string) {
	t.Helper()
	f := setup()
	d := &spoolStub{fakeDevice: f.device, samples: make(chan string, 10)}
	t.Cleanup(func() { close(d.samples) })
	f.OS = d
	now := time.Now()
	f.now = func() time.Time { return now }
	id, guest, pin := f.orderTest(t)
	f.p.ID = "local"
	if auto {
		grant, offer := f.prepareRelease(t, id, guest)
		f.post(t, "counter/request", guest, "", "", offer, 200)
		f.post(t, "device/dispatch", f.Key, id, "", grant, 200)
	} else {
		ticket := f.post(t, "device/check", f.Key, id, "", "", 200).Ticket
		f.post(t, "device/print", f.Key, id, "", ticket, 200)
	}
	o := f.findOrder(id)
	if o.Queue == nil || o.Queue.State != "checking" || o.Job != 22 {
		t.Fatal("watch missing")
	}
	return f, d, o, guest, pin
}
func deliverSample(t *testing.T, f *fixture, d *spoolStub, o *order, s string) {
	t.Helper()
	d.samples <- s
	deadline := time.Now().Add(time.Second)
	for len(o.Queue.pending) == 0 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if len(o.Queue.pending) == 0 {
		t.Fatal("reader did not reply")
	}
	f.purge()
}
func TestQueueStatusFlags(t *testing.T) {
	for flags, want := range map[uint32]string{0: "paused", 1: "paused", 2: "fault", 4: "removed", 8: "spooling", 16: "printing", 32: "offline", 64: "paper", 128: "sent", 256: "removed", 512: "fault", 1024: "fault", 2048: "waiting", 4096: "sent", 16 | 64 | 128: "paper", 4096 | 32: "offline", 16 | 1: "paused", 128 | 4: "removed", 128 | 512: "fault"} {
		if got := jobStatus(flags, false); got != want {
			t.Fatalf("%x got %s", flags, got)
		}
		if jobStatus(flags, true) != "custom" {
			t.Fatal("driver text ignored")
		}
	}
}
func TestQueueRecoveryRequiresInspection(t *testing.T) {
	for _, auto := range []bool{true, false} {
		f, d, o, guest, pin := startWatch(t, auto)
		for _, state := range []string{"paper", "printing", "sent"} {
			f.post(t, "counter/verify", f.Key, o.ID, "1", "", 409)
			deliverSample(t, f, d, o, state)
			received := f.post(t, "counter/status", guest, "", "", "", 200).Order
			if received.Queue.State != state || received.State != "submitted" {
				t.Fatal("wrong status")
			}
			f.post(t, "counter/collect", f.Key, o.ID, pin, "", 409)
			now := f.now().Add(2 * time.Second)
			f.now = func() time.Time { return now }
			f.post(t, "counter/list", f.Key, "", "", "", 200)
		}
		for _, n := range []string{"", "0", "2", "01", "one"} {
			if f.post(t, "counter/verify", f.Key, o.ID, n, "", 409).Error != "sheetMismatch" {
				t.Fatal("invalid count accepted")
			}
		}
		f.post(t, "counter/verify", f.Key, o.ID, "1", "", 200)
		if o.Queue != nil || o.State != "ready" || d.sent != 1 {
			t.Fatal("pickup or repeat")
		}
		f.post(t, "counter/collect", f.Key, o.ID, pin, "", 200)
	}
}
func TestQueueReviewCannotBypassPrinter(t *testing.T) {
	f, d, o, _, _ := startWatch(t, true)
	deliverSample(t, f, d, o, "offline")
	f.post(t, "counter/issue", f.Key, o.ID, "", "", 200)
	for _, action := range []string{"verify", "void"} {
		if f.post(t, "counter/"+action, f.Key, o.ID, "1", "", 409).Error != "queuePending" {
			t.Fatal("bypass")
		}
	}
	if o.State != "review" || d.sent != 1 {
		t.Fatal("lost hold")
	}
}
func TestQueueSlowReaderAndExpiry(t *testing.T) {
	f, d, o, _, pin := startWatch(t, false)
	prev := o.Queue.pending
	for i := 0; i < 10; i++ {
		f.post(t, "counter/list", f.Key, "", "", "", 200)
	}
	if prev != o.Queue.pending || len(f.readers) != 1 {
		t.Fatal("overlapping lookups")
	}
	now := f.now().Add(7 * time.Second)
	f.now = func() time.Time { return now }
	f.purge()
	d.samples <- "printing"
	f.purge()
	if o.Queue.State != "unknown" || o.State != "submitted" {
		t.Fatal("late read or false completion")
	}
	f.post(t, "counter/collect", f.Key, o.ID, pin, "", 409)
	f.post(t, "counter/verify", f.Key, o.ID, "1", "", 200)
	if o.Queue != nil || d.sent != 1 {
		t.Fatal("late status")
	}
}
func TestQueuePrivateDataAndFallback(t *testing.T) {
	f, d, o, guest, _ := startWatch(t, false)
	if !strings.HasPrefix(d.tag, "PayNPrint A4 ") || d.tag == spoolTitle() {
		t.Fatal("missing random marker")
	}
	deliverSample(t, f, d, o, "Secret printer and user")
	if o.Queue.State != "unknown" {
		t.Fatal("unknown status forwarded")
	}
	data, _ := json.Marshal(o.Queue)
	if string(data) != `{"state":"unknown"}` {
		t.Fatal("private data")
	}
	f.post(t, "counter/verify", guest, o.ID, "1", "", 404)
	f.post(t, "counter/collect", f.Key, o.ID, o.pin, "", 409)
}
func TestQueueManualWatch(t *testing.T) {
	f := setup()
	d := &spoolStub{fakeDevice: f.device, samples: make(chan string, 1)}
	defer close(d.samples)
	f.OS = d
	ticket := f.post(t, "device/check", f.Key, "", "", "", 200).Ticket
	f.post(t, "device/print", f.Key, "", "", ticket, 200)
	if f.manual == nil || len(f.manual.ref) != 64 {
		t.Fatal("manual job untracked")
	}
	d.samples <- "sent"
	now := f.now().Add(11 * time.Minute)
	f.now = func() time.Time { return now }
	f.purge()
	if f.manual != nil || d.sent != 1 {
		t.Fatal("expired manual watch")
	}
}
func TestQueueDuplexCount(t *testing.T) {
	f := setup()
	o := &order{ID: "PN-TEST", Pages: 3, Copies: 2, Duplex: true, State: "submitted", expires: f.now().Add(time.Minute), Queue: &jobWatch{State: "removed"}}
	f.counter.orders = []*order{o}
	f.post(t, "counter/verify", f.Key, o.ID, "3", "", 409)
	f.post(t, "counter/verify", f.Key, o.ID, "6", "", 409)
	f.post(t, "counter/verify", f.Key, o.ID, "4", "", 200)
	if o.State != "ready" || f.device.sent != 0 {
		t.Fatal("incorrect sheet count")
	}
}
