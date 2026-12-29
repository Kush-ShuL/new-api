package controller

import (
	"bytes"
	"errors"
	"net/http"
	"slices"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

// Only observe flushed, complete lines. The existing channel tester still
// receives the untouched recorder for response validation and usage logging.
type fingerprintWriter struct {
	gin.ResponseWriter
	body   *bytes.Buffer
	offset int
	onText func(string)
}

func (w *fingerprintWriter) Flush() {
	w.ResponseWriter.Flush()
	b := w.body.Bytes()[w.offset:]
	end := bytes.LastIndexByte(b, '\n') + 1
	if end == 0 {
		return
	}
	w.offset += end
	if text := fingerprintText(b[:end]); text != "" {
		w.onText(text)
	}
}

type fingerprintRetry struct {
	TaskID string `json:"task_id"`
	Index  int    `json:"index"`
}
type fingerprintSample struct {
	Prompt     string  `json:"prompt"`
	Expected   int     `json:"expected"`
	Text       string  `json:"text"`
	Status     string  `json:"status"`
	Count      int     `json:"count"`
	FirstToken *int64  `json:"first_token_ms"`
	Speed      float64 `json:"speed"`
}
type fingerprintFrame struct {
	fingerprintTarget
	Samples []fingerprintSample `json:"samples"`
}
type fingerprintStream struct {
	options fingerprintOptions
	mu      sync.Mutex
	frames  []fingerprintFrame
	version int
	done    bool
	retries chan int
	pending [3]bool
	sealed  bool
}

// Keep only recent, server-generated samples. Neither prompts nor model
// outputs are accepted from the client or copied into the task database.
var fingerprintStreams = struct {
	sync.Mutex
	ids     []string
	entries map[string]*fingerprintStream
}{entries: make(map[string]*fingerprintStream)}

func newFingerprintStream(id string, options fingerprintOptions) *fingerprintStream {
	fingerprintStreams.Lock()
	defer fingerprintStreams.Unlock()
	if stream := fingerprintStreams.entries[id]; stream != nil {
		return stream
	}
	s := &fingerprintStream{options: options, retries: make(chan int, 3)}
	fingerprintStreams.entries[id] = s
	fingerprintStreams.ids = append(fingerprintStreams.ids, id)
	if len(fingerprintStreams.ids) > 40 {
		delete(fingerprintStreams.entries, fingerprintStreams.ids[0])
		fingerprintStreams.ids = fingerprintStreams.ids[1:]
	}
	return s
}
func getFingerprintStream(id string) *fingerprintStream {
	fingerprintStreams.Lock()
	defer fingerprintStreams.Unlock()
	return fingerprintStreams.entries[id]
}
func (s *fingerprintStream) finish() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i, frame := range s.frames {
		s.frames[i].Samples = slices.Clone(frame.Samples)
		for j, sample := range frame.Samples {
			if sample.Status == "queued" || sample.Status == "waiting" || sample.Status == "streaming" {
				s.frames[i].Samples[j].Status = "failed"
			}
		}
	}
	s.done = true
	s.version++
}
func (s *fingerprintStream) publish(target fingerprintTarget, samples []fingerprintSample) {
	s.mu.Lock()
	defer s.mu.Unlock()
	frame := fingerprintFrame{target, slices.Clone(samples)}
	for i, queued := range s.pending {
		if queued {
			frame.Samples[i] = resetFingerprintSample(samples[i])
			if samples[i].Status == "queued" {
				s.pending[i] = false
			}
		}
	}
	if len(s.frames) > 0 && s.frames[len(s.frames)-1].fingerprintTarget == target {
		s.frames[len(s.frames)-1] = frame
	} else {
		s.sealed = false
		s.frames = append(s.frames, frame)
	}
	s.version++
}

func resetFingerprintSample(old fingerprintSample) fingerprintSample {
	return fingerprintSample{Prompt: old.Prompt, Expected: old.Expected, Status: "queued"}
}

// A retry can arrive before the runner publishes its first frame. In that
// case the caller has already checked the failed slot in the parent frame.
func (s *fingerprintStream) queueRetry(target fingerprintTarget, index int, fromParent bool) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.done || s.sealed || s.pending[index] {
		return false
	}
	if len(s.frames) == 0 {
		if !fromParent {
			return false
		}
	} else {
		frame := &s.frames[len(s.frames)-1]
		if frame.fingerprintTarget != target || frame.Samples[index].Status != "failed" {
			return false
		}
		frame.Samples = slices.Clone(frame.Samples)
		frame.Samples[index] = resetFingerprintSample(frame.Samples[index])
		s.version++
	}
	s.pending[index] = true
	s.retries <- index
	return true
}

// Closing admission and checking the queue must be atomic with queueRetry.
func (s *fingerprintStream) sealIfIdle() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sealed = len(s.retries) == 0
	return s.sealed
}
func (s *fingerprintStream) snapshot() ([]fingerprintFrame, int, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.frames), s.version, s.done
}

func retrySamples(plan fingerprintPlan) []fingerprintSample {
	stream := getFingerprintStream(plan.Retry.TaskID)
	if stream == nil {
		return nil
	}
	frames, _, done := stream.snapshot()
	if !done {
		return nil
	}
	for _, f := range frames {
		if f.fingerprintTarget != plan.Targets[0] || len(f.Samples) != 3 || f.Samples[plan.Retry.Index].Status != "failed" {
			continue
		}
		samples := slices.Clone(f.Samples)
		samples[plan.Retry.Index] = resetFingerprintSample(samples[plan.Retry.Index])
		return samples
	}
	return nil
}

func StreamFingerprints(c *gin.Context) {
	id := c.Param("task_id")
	stream := getFingerprintStream(id)
	c.Header("Cache-Control", "no-cache, no-transform")
	// A short read also works through proxies that buffer event streams.
	if c.Query("snapshot") == "1" {
		if stream == nil {
			c.Status(http.StatusNoContent)
			return
		}
		frames, version, done := stream.snapshot()
		c.JSON(http.StatusOK, gin.H{"frames": frames, "version": version, "done": done})
		return
	}
	if stream == nil {
		task, err := model.GetSystemTaskByTaskID(id)
		if err != nil || task == nil || task.Type != fingerprintTask {
			common.ApiErrorStatus(c, http.StatusNotFound, errors.New("unknown fingerprint test"))
			return
		}
		if task.Status != model.SystemTaskStatusPending && task.Status != model.SystemTaskStatusRunning {
			c.Status(http.StatusNoContent)
			return
		}
	}
	c.Header("Content-Type", "text/event-stream")
	c.Header("X-Accel-Buffering", "no")
	c.Writer.Flush()
	ticker := time.NewTicker(160 * time.Millisecond)
	defer ticker.Stop()
	last, heartbeat := -1, time.Now()
	waiting := time.Now()
	for {
		if stream == nil {
			stream = getFingerprintStream(id)
			if time.Since(waiting) > 30*time.Second {
				return
			}
		}
		if stream != nil {
			frames, version, done := stream.snapshot()
			if version != last {
				payload, err := common.Marshal(gin.H{"frames": frames, "version": version, "done": done})
				if err != nil {
					return
				}
				if _, err = c.Writer.WriteString("data: " + string(payload) + "\n\n"); err != nil {
					return
				}
				c.Writer.Flush()
				last, heartbeat = version, time.Now()
			}
			if done {
				return
			}
		}
		if time.Since(heartbeat) >= 10*time.Second {
			if _, err := c.Writer.WriteString(": ping\n\n"); err != nil {
				return
			}
			c.Writer.Flush()
			heartbeat = time.Now()
		}
		select {
		case <-c.Request.Context().Done():
			return
		case <-ticker.C:
		}
	}
}
