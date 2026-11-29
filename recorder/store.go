package main

import (
	"sync"
	"time"
)

// Store keeps the most recent runs in memory only. Nothing is written to disk;
// restarting the recorder forgets everything.
type Store struct {
	mu         sync.Mutex
	keepRuns   int
	maxRecords int
	runs       map[string]*Run
	order      []string // oldest first
	now        func() time.Time
}

// Run is one press of Run and everything recorded until it ended.
type Run struct {
	ID       string    `json:"id"`
	Received time.Time `json:"received"`
	Level    *int      `json:"level"`
	Target   string    `json:"target"`
	// Status is empty while the run is still going.
	Status  string   `json:"status"`
	Reached []int    `json:"reached"`
	Records []Record `json:"records"`
	// Dropped counts records past the per-run limit.
	Dropped int `json:"dropped"`
}

// Summary is a run without its records, for the list.
type Summary struct {
	ID       string    `json:"id"`
	Received time.Time `json:"received"`
	Level    *int      `json:"level"`
	Target   string    `json:"target"`
	Status   string    `json:"status"`
	Reached  []int     `json:"reached"`
	Records  int       `json:"records"`
}

// NewStore keeps up to keepRuns runs, each with up to maxRecords records.
func NewStore(keepRuns, maxRecords int) *Store {
	return &Store{
		keepRuns:   keepRuns,
		maxRecords: maxRecords,
		runs:       map[string]*Run{},
		now:        time.Now,
	}
}

// Add files a record under its run, starting the run if it is new.
func (s *Store) Add(r Record) {
	s.mu.Lock()
	defer s.mu.Unlock()

	run, ok := s.runs[r.Run]
	if !ok {
		run = &Run{ID: r.Run, Received: s.now(), Reached: []int{}, Records: []Record{}}
		s.runs[r.Run] = run
		s.order = append(s.order, r.Run)
		for len(s.order) > s.keepRuns {
			delete(s.runs, s.order[0])
			s.order = s.order[1:]
		}
	}
	// The summary always follows, even when the record body is dropped at the
	// cap, so a runaway loop still shows how the run ended.
	switch r.Type {
	case "run_start":
		run.Level = r.Level
		run.Target = r.Target
	case "checkpoint":
		run.Reached = append(run.Reached, *r.Index)
	case "run_end":
		run.Status = r.Status
	}

	if len(run.Records) >= s.maxRecords {
		run.Dropped++
		return
	}
	run.Records = append(run.Records, r)
}

// List returns the kept runs, newest first, without their records.
func (s *Store) List() []Summary {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Summary, 0, len(s.order))
	for i := len(s.order) - 1; i >= 0; i-- {
		r := s.runs[s.order[i]]
		out = append(out, Summary{
			ID: r.ID, Received: r.Received, Level: r.Level, Target: r.Target,
			Status: r.Status, Reached: append([]int{}, r.Reached...), Records: len(r.Records),
		})
	}
	return out
}

// Get returns a copy of one run, or false if it isn't kept.
func (s *Store) Get(id string) (Run, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.runs[id]
	if !ok {
		return Run{}, false
	}
	cp := *r
	cp.Reached = append([]int{}, r.Reached...)
	cp.Records = append([]Record{}, r.Records...)
	return cp, true
}
