package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

// The same records the web app's RunRecorder sends (web/src/levels/runRecorder.ts).
var sampleRun = []string{
	`{"type":"run_start","run":"r1","seq":0,"t":0,"level":3,"target":"sim","checkpoints":[[0,0],[300,0]]}`,
	`{"type":"block","run":"r1","seq":1,"t":20,"from":null,"to":"b1","kind":"move_forward","args":{"STEPS":3}}`,
	`{"type":"move_end","run":"r1","seq":2,"t":2100,"block":"b1","kind":"forward","wantMm":300,"gotMm":250,"result":"short","reason":"bump"}`,
	`{"type":"checkpoint","run":"r1","seq":3,"t":2050,"index":1,"pose":{"x":300,"y":1,"heading":0},"distanceMm":3}`,
	`{"type":"sees","run":"r1","seq":4,"t":2200,"variable":"water_bottle","confidence":0.87}`,
	`{"type":"run_end","run":"r1","seq":5,"t":2300,"status":"finished","reached":[1]}`,
}

func TestParseRecordAcceptsEveryShape(t *testing.T) {
	for _, s := range sampleRun {
		if _, err := ParseRecord([]byte(s)); err != nil {
			t.Errorf("%s: %v", s, err)
		}
	}
	// "nothing seen" is a null variable.
	if _, err := ParseRecord([]byte(`{"type":"sees","run":"r1","seq":9,"t":1,"variable":null,"confidence":0.2}`)); err != nil {
		t.Errorf("null variable: %v", err)
	}
}

func TestParseRecordRejects(t *testing.T) {
	bad := map[string]string{
		"not json":       `hello`,
		"unknown type":   `{"type":"photo","run":"r1","seq":0,"t":0}`,
		"extra field":    `{"type":"sees","run":"r1","seq":0,"t":0,"confidence":0.5,"jpeg":"/9j/4AAQ"}`,
		"missing run":    `{"type":"run_end","seq":0,"t":0,"status":"finished","reached":[]}`,
		"missing seq":    `{"type":"run_end","run":"r1","t":0,"status":"finished","reached":[]}`,
		"bad target":     `{"type":"run_start","run":"r1","seq":0,"t":0,"target":"moon"}`,
		"bad result":     `{"type":"move_end","run":"r1","seq":0,"t":0,"kind":"forward","wantMm":1,"gotMm":1,"result":"meh","reason":"done"}`,
		"bad reason":     `{"type":"move_end","run":"r1","seq":0,"t":0,"kind":"forward","wantMm":1,"gotMm":1,"result":"short","reason":"why"}`,
		"checkpoint 0":   `{"type":"checkpoint","run":"r1","seq":0,"t":0,"index":0,"pose":{"x":0,"y":0,"heading":0},"distanceMm":0}`,
		"no pose":        `{"type":"checkpoint","run":"r1","seq":0,"t":0,"index":1,"distanceMm":0}`,
		"confidence > 1": `{"type":"sees","run":"r1","seq":0,"t":0,"variable":"cup","confidence":1.5}`,
		"object arg":     `{"type":"block","run":"r1","seq":0,"t":0,"to":"b","kind":"k","args":{"x":{"y":1}}}`,
		"two values":     `{"type":"run_end","run":"r1","seq":0,"t":0,"status":"finished","reached":[]} {}`,
		"bad status":     `{"type":"run_end","run":"r1","seq":0,"t":0,"status":"exploded","reached":[]}`,
	}
	for name, s := range bad {
		if _, err := ParseRecord([]byte(s)); err == nil {
			t.Errorf("%s: accepted %s", name, s)
		}
	}
}

func TestStoreKeepsLatestRunsInOrder(t *testing.T) {
	s := NewStore(2, 100)
	for _, id := range []string{"a", "b", "c"} {
		s.Add(mustParse(t, `{"type":"run_start","run":"`+id+`","seq":0,"t":0,"target":"sim"}`))
	}
	list := s.List()
	if len(list) != 2 || list[0].ID != "c" || list[1].ID != "b" {
		t.Fatalf("want [c b], got %+v", list)
	}
	if _, ok := s.Get("a"); ok {
		t.Error("oldest run should be gone")
	}
}

func TestStoreSummarisesARun(t *testing.T) {
	s := NewStore(5, 100)
	for _, line := range sampleRun {
		s.Add(mustParse(t, line))
	}
	run, ok := s.Get("r1")
	if !ok {
		t.Fatal("run r1 missing")
	}
	if run.Status != "finished" || run.Target != "sim" || run.Level == nil || *run.Level != 3 {
		t.Errorf("summary wrong: %+v", run)
	}
	if len(run.Reached) != 1 || run.Reached[0] != 1 || len(run.Records) != len(sampleRun) {
		t.Errorf("reached %v, %d records", run.Reached, len(run.Records))
	}
}

func TestStoreCapsRecordsPerRun(t *testing.T) {
	s := NewStore(5, 2)
	for _, line := range sampleRun {
		s.Add(mustParse(t, line))
	}
	run, _ := s.Get("r1")
	if len(run.Records) != 2 || run.Dropped != len(sampleRun)-2 {
		t.Errorf("want 2 kept and %d dropped, got %d and %d", len(sampleRun)-2, len(run.Records), run.Dropped)
	}
	// run_end and the checkpoint were dropped, but the summary still has them.
	if run.Status != "finished" || len(run.Reached) != 1 || run.Reached[0] != 1 {
		t.Errorf("summary went stale at the cap: status %q, reached %v", run.Status, run.Reached)
	}
}

func TestServerRecordsARunOverWebSocket(t *testing.T) {
	store := NewStore(5, 100)
	srv := httptest.NewServer(NewHandler(store, t.Logf))
	defer srv.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	conn, _, err := websocket.Dial(ctx, wsURL(srv), &websocket.DialOptions{
		HTTPHeader: http.Header{"Origin": {"http://localhost:5173"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	send := append([]string{`{"type":"photo","run":"r1","seq":9,"t":0}`}, sampleRun...) // the bad one is skipped
	for _, line := range send {
		if err := conn.Write(ctx, websocket.MessageText, []byte(line)); err != nil {
			t.Fatal(err)
		}
	}
	conn.Close(websocket.StatusNormalClosure, "")

	waitFor(t, func() bool { r, ok := store.Get("r1"); return ok && r.Status == "finished" })

	var list []Summary
	getJSON(t, srv.URL+"/runs", &list)
	if len(list) != 1 || list[0].ID != "r1" || list[0].Records != len(sampleRun) {
		t.Fatalf("GET /runs: %+v", list)
	}
	var run Run
	getJSON(t, srv.URL+"/runs/r1", &run)
	if len(run.Records) != len(sampleRun) || run.Records[2].Result != "short" {
		t.Fatalf("GET /runs/r1: %+v", run)
	}
	if resp, _ := http.Get(srv.URL + "/runs/nope"); resp.StatusCode != http.StatusNotFound {
		t.Errorf("unknown run: %d", resp.StatusCode)
	}
}

func TestServerRefusesOtherWebsites(t *testing.T) {
	srv := httptest.NewServer(NewHandler(NewStore(5, 100), t.Logf))
	defer srv.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, resp, err := websocket.Dial(ctx, wsURL(srv), &websocket.DialOptions{
		HTTPHeader: http.Header{"Origin": {"https://example.com"}},
	})
	if err == nil {
		t.Fatal("a page from another site was allowed to send records")
	}
	if resp != nil && resp.StatusCode != http.StatusForbidden {
		t.Errorf("want 403, got %d", resp.StatusCode)
	}
}

func TestCheckLoopback(t *testing.T) {
	for _, ok := range []string{"127.0.0.1:8090", "localhost:8090", "[::1]:8090"} {
		if err := checkLoopback(ok); err != nil {
			t.Errorf("%s: %v", ok, err)
		}
	}
	for _, bad := range []string{"0.0.0.0:8090", ":8090", "192.168.4.2:8090", "nonsense"} {
		if checkLoopback(bad) == nil {
			t.Errorf("%s was allowed", bad)
		}
	}
}

func mustParse(t *testing.T, s string) Record {
	t.Helper()
	r, err := ParseRecord([]byte(s))
	if err != nil {
		t.Fatalf("%s: %v", s, err)
	}
	return r
}

func wsURL(srv *httptest.Server) string {
	return "ws" + strings.TrimPrefix(srv.URL, "http") + "/runs"
}

func getJSON(t *testing.T, url string, v any) {
	t.Helper()
	resp, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if err := json.NewDecoder(resp.Body).Decode(v); err != nil {
		t.Fatal(err)
	}
}

func waitFor(t *testing.T, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for !ok() {
		if time.Now().After(deadline) {
			t.Fatal("timed out")
		}
		time.Sleep(10 * time.Millisecond)
	}
}
