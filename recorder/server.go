package main

import (
	"encoding/json"
	"log"
	"net/http"
	"strings"

	"github.com/coder/websocket"
)

// The smartboard app is served from http://localhost or http://127.0.0.1 (any
// port), so only those pages may open the WebSocket. A web page from anywhere
// else can't send records to the recorder.
var localOrigins = []string{"localhost", "localhost:*", "127.0.0.1", "127.0.0.1:*"}

const maxMessageBytes = 16 << 10 // a record is a few hundred bytes

// NewHandler serves:
//
//	GET /runs (WebSocket)  the app sends run records here
//	GET /runs (plain)      the kept runs, newest first, without records
//	GET /runs/<id>         one run with all its records
func NewHandler(store *Store, logf func(format string, args ...any)) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /runs", func(w http.ResponseWriter, r *http.Request) {
		if isWebSocket(r) {
			receive(w, r, store, logf)
			return
		}
		writeJSON(w, store.List())
	})

	mux.HandleFunc("GET /runs/{id}", func(w http.ResponseWriter, r *http.Request) {
		run, ok := store.Get(r.PathValue("id"))
		if !ok {
			http.Error(w, "no such run", http.StatusNotFound)
			return
		}
		writeJSON(w, run)
	})

	return mux
}

func receive(w http.ResponseWriter, r *http.Request, store *Store, logf func(string, ...any)) {
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: localOrigins})
	if err != nil {
		return // Accept has already answered (e.g. 403 for another origin)
	}
	defer conn.CloseNow()
	conn.SetReadLimit(maxMessageBytes)

	ctx := r.Context()
	for {
		typ, data, err := conn.Read(ctx)
		if err != nil {
			return // closed by the app, or too big
		}
		if typ != websocket.MessageText {
			logf("ignored a binary message")
			continue
		}
		rec, err := ParseRecord(data)
		if err != nil {
			logf("ignored a message: %v", err)
			continue
		}
		store.Add(rec)
		if rec.Type == "run_start" || rec.Type == "run_end" {
			logf("%s %s", rec.Run, describe(rec))
		}
	}
}

func describe(r Record) string {
	if r.Type == "run_start" {
		return "started on " + r.Target
	}
	return "ended: " + r.Status
}

func isWebSocket(r *http.Request) bool {
	return strings.EqualFold(r.Header.Get("Upgrade"), "websocket")
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("write: %v", err)
	}
}
