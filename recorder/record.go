package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
)

// Record is one run record sent by the smartboard app (issue #59).
// Every record has type, run, seq and t; the other fields depend on type.
// Unknown fields are rejected, so nothing else (such as camera frames) can be
// slipped in.
type Record struct {
	Type string `json:"type"`
	Run  string `json:"run"`
	Seq  *int   `json:"seq"`
	// T is milliseconds since Run was pressed.
	T *int64 `json:"t"`

	// run_start
	Level       *int     `json:"level,omitempty"`
	Target      string   `json:"target,omitempty"`
	Checkpoints [][2]int `json:"checkpoints,omitempty"`

	// block (Kind is also used by move_end)
	From *string        `json:"from,omitempty"`
	To   string         `json:"to,omitempty"`
	Kind string         `json:"kind,omitempty"`
	Args map[string]any `json:"args,omitempty"`

	// move_end
	Block  *string `json:"block,omitempty"`
	WantMm *int    `json:"wantMm,omitempty"`
	GotMm  *int    `json:"gotMm,omitempty"`
	Result string  `json:"result,omitempty"`
	Reason string  `json:"reason,omitempty"`

	// checkpoint
	Index      *int  `json:"index,omitempty"`
	Pose       *Pose `json:"pose,omitempty"`
	DistanceMm *int  `json:"distanceMm,omitempty"`

	// sees
	Variable   *string  `json:"variable,omitempty"`
	Confidence *float64 `json:"confidence,omitempty"`

	// run_end
	Status  string `json:"status,omitempty"`
	Reached []int  `json:"reached,omitempty"`
}

// Pose is where the robot was, in mm and degrees, from its wheel encoders.
type Pose struct {
	X       *int `json:"x"`
	Y       *int `json:"y"`
	Heading *int `json:"heading"`
}

const (
	maxRunIDLen      = 64
	maxCheckpoints   = 100
	maxArgs          = 20
	maxStringField   = 64
	maxReachedLength = maxCheckpoints
)

var (
	targets  = set("sim", "real")
	moves    = set("forward", "backward", "turn_left", "turn_right")
	results  = set("on_target", "short", "past")
	reasons  = set("done", "bump", "stop", "lost")
	statuses = set("finished", "stopped", "error", "off_track")
)

// ParseRecord decodes one message and checks it against the record shapes.
func ParseRecord(data []byte) (Record, error) {
	var r Record
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&r); err != nil {
		return Record{}, fmt.Errorf("not a run record: %w", err)
	}
	if dec.More() {
		return Record{}, errors.New("not a run record: more than one value")
	}
	if err := r.Validate(); err != nil {
		return Record{}, err
	}
	return r, nil
}

// Validate checks the fields every record needs, then the ones for its type.
func (r Record) Validate() error {
	if r.Run == "" || len(r.Run) > maxRunIDLen {
		return errors.New("run: missing or too long")
	}
	if r.Seq == nil || *r.Seq < 0 {
		return errors.New("seq: missing or negative")
	}
	if r.T == nil || *r.T < 0 {
		return errors.New("t: missing or negative")
	}

	switch r.Type {
	case "run_start":
		if !targets[r.Target] {
			return errors.New(`run_start: target must be "sim" or "real"`)
		}
		if len(r.Checkpoints) > maxCheckpoints {
			return errors.New("run_start: too many checkpoints")
		}
	case "block":
		if r.To == "" || len(r.To) > maxStringField || r.Kind == "" || len(r.Kind) > maxStringField {
			return errors.New("block: to and kind are required")
		}
		if len(r.Args) > maxArgs {
			return errors.New("block: too many args")
		}
		for k, v := range r.Args {
			switch x := v.(type) {
			case float64:
			case string:
				if len(x) > maxStringField {
					return fmt.Errorf("block: arg %q too long", k)
				}
			default:
				return fmt.Errorf("block: arg %q must be a number or a short string", k)
			}
		}
	case "move_end":
		if !moves[r.Kind] {
			return errors.New("move_end: unknown kind")
		}
		if r.WantMm == nil || r.GotMm == nil || *r.WantMm < 0 || *r.GotMm < 0 {
			return errors.New("move_end: wantMm and gotMm are required")
		}
		if !results[r.Result] {
			return errors.New("move_end: result must be on_target, short or past")
		}
		if !reasons[r.Reason] {
			return errors.New("move_end: reason must be done, bump, stop or lost")
		}
	case "checkpoint":
		if r.Index == nil || *r.Index < 1 {
			return errors.New("checkpoint: index must be 1 or more")
		}
		if r.Pose == nil || r.Pose.X == nil || r.Pose.Y == nil || r.Pose.Heading == nil {
			return errors.New("checkpoint: pose needs x, y and heading")
		}
		if r.DistanceMm == nil || *r.DistanceMm < 0 {
			return errors.New("checkpoint: distanceMm is required")
		}
	case "sees":
		if r.Confidence == nil || *r.Confidence < 0 || *r.Confidence > 1 {
			return errors.New("sees: confidence must be between 0 and 1")
		}
		if r.Variable != nil && len(*r.Variable) > maxStringField {
			return errors.New("sees: variable too long")
		}
	case "run_end":
		if !statuses[r.Status] {
			return errors.New("run_end: unknown status")
		}
		if len(r.Reached) > maxReachedLength {
			return errors.New("run_end: too many checkpoints reached")
		}
	default:
		return fmt.Errorf("unknown record type %q", r.Type)
	}
	return nil
}

func set(values ...string) map[string]bool {
	m := make(map[string]bool, len(values))
	for _, v := range values {
		m[v] = true
	}
	return m
}
