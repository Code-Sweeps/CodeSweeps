// Command recorder keeps run records from the smartboard app (issue #59).
//
// The app sends a record for each block, move, checkpoint and vision result
// over a WebSocket. The recorder keeps the latest runs in memory only and
// serves them back as JSON. It listens on loopback only: other devices on the
// classroom Wi-Fi can't reach it.
package main

import (
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"time"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:8090", "where to listen (loopback addresses only)")
	keep := flag.Int("keep", 20, "how many runs to keep in memory")
	maxRecords := flag.Int("max-records", 5000, "most records kept per run")
	flag.Parse()

	if err := checkLoopback(*addr); err != nil {
		fmt.Fprintln(os.Stderr, "recorder:", err)
		os.Exit(2)
	}

	store := NewStore(*keep, *maxRecords)
	srv := &http.Server{
		Addr:              *addr,
		Handler:           NewHandler(store, log.Printf),
		ReadHeaderTimeout: 5 * time.Second,
	}
	log.Printf("recorder: ws://%s/runs (in memory, keeps %d runs)", *addr, *keep)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

// checkLoopback refuses addresses other devices could reach.
func checkLoopback(addr string) error {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return fmt.Errorf("bad -addr %q: %w", addr, err)
	}
	if host == "localhost" {
		return nil
	}
	ip := net.ParseIP(host)
	if ip == nil || !ip.IsLoopback() {
		return fmt.Errorf("-addr %q is not a loopback address; run records stay on this laptop", addr)
	}
	return nil
}
