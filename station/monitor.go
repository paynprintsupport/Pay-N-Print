package main

import "time"

// Only State is serialized. The queue name and random title never go to a
// phone or into a report. No job number or printer is accepted from a poll.
type jobWatch struct {
	State            string `json:"state"`
	name, title, ref string
	id               int
	expires, last    time.Time
	pending          <-chan string
}
type jobReader interface {
	JobState(string, int, string) string
}

// JOB_INFO_1 flags. A driver may report PRINTED when it merely handed off
// the job. Even the final flag requires the operator to inspect the sheets.
func jobStatus(flags uint32, custom bool) string {
	const (
		paused    = 0x1
		problem   = 0x2
		deleting  = 0x4
		spooling  = 0x8
		printing  = 0x10
		offline   = 0x20
		paper     = 0x40
		printed   = 0x80
		deleted   = 0x100
		blocked   = 0x200
		attention = 0x400
		restart   = 0x800
		complete  = 0x1000
	)
	// Driver-defined text may be localized and sensitive. Never parse or
	// expose it. Direct the operator to the Windows queue instead.
	switch {
	case custom:
		return "custom"
	case flags&(deleted|deleting) != 0:
		return "removed"
	case flags&paper != 0:
		return "paper"
	case flags&offline != 0:
		return "offline"
	case flags&paused != 0 || flags == 0:
		return "paused"
	case flags&(problem|attention|blocked) != 0:
		return "fault"
	case flags&restart != 0:
		return "waiting"
	case flags&(complete|printed) != 0:
		return "sent"
	case flags&printing != 0:
		return "printing"
	case flags&spooling != 0:
		return "spooling"
	default:
		return "custom"
	}
}

func (w *jobWatch) inspectable() bool {
	return w == nil || w.State == "unknown" || w.State == "removed" || w.State == "sent"
}
func (s *Station) observe(d Printer, job int, title string) *jobWatch {
	w := &jobWatch{State: "checking", id: job, name: d.Name, title: title, expires: s.now().Add(10 * time.Minute)}
	w.refresh(s, true)
	return w
}

// Called only under the station lock. A slow GetJob must not hold the lock,
// create an unbounded backlog of readers or overwrite a newer job's state.
func (w *jobWatch) refresh(s *Station, poll bool) {
	if w == nil || w.inspectable() {
		return
	}
	now := s.now()
	if !now.Before(w.expires) {
		w.State = "unknown"
		w.pending = nil
		return
	}
	if w.pending != nil {
		select {
		case value := <-w.pending:
			w.pending = nil
			switch value {
			case "paper", "offline", "paused", "fault", "spooling", "printing", "waiting", "sent", "removed", "custom":
				w.State = value
			default:
				w.State = "unknown"
			}
		default:
			if now.Sub(w.last) >= 6*time.Second {
				w.State = "unknown"
				w.pending = nil
			}
			return
		}
	}
	if !poll || w.inspectable() || !w.last.IsZero() && now.Sub(w.last) < 1500*time.Millisecond {
		return
	}
	reader, ok := s.OS.(jobReader)
	if !ok {
		w.State = "unknown"
		return
	}
	if s.readers == nil {
		s.readers = make(chan struct{}, 2)
	}
	slots := s.readers
	select {
	case slots <- struct{}{}:
	default:
		if w.last.IsZero() {
			w.last = now
		} else if now.Sub(w.last) > 6*time.Second {
			w.State = "unknown"
		}
		return
	}
	ch := make(chan string, 1)
	w.pending = ch
	w.last = now
	go func(name string, id int, title string) {
		defer func() { <-slots }()
		ch <- reader.JobState(name, id, title)
	}(w.name, w.id, w.title)
}

// Random, non-identifying spool titles distinguish recycled Windows job IDs.
func spoolTitle() string { return "PayNPrint A4 " + nonce()[:16] }
