package controller

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	lmfpd "github.com/Ikaleio/dubias/sdk/go"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
)

type fingerprintProbe struct {
	options fingerprintOptions
	prompt  string
	onText  func(string)
}

func setFingerprintChallenge(request dto.Request, prompt string, options fingerprintOptions) error {
	if options.Tier == "default" {
		options.Tier = ""
	}
	switch req := request.(type) {
	case *dto.OpenAIResponsesRequest:
		input, err := common.Marshal([]map[string]string{{"role": "user", "content": prompt}})
		if err != nil {
			return err
		}
		req.Input = input
		req.Store = common.RawMessage("false")
		req.MaxOutputTokens = nil
		req.ServiceTier = options.Tier
		if options.Effort != "" {
			req.Reasoning = &dto.Reasoning{Effort: options.Effort}
		}
	case *dto.GeneralOpenAIRequest:
		req.ReasoningEffort = options.Effort
		name := strings.ToLower(req.Model)
		if name == "deepseek-flash" || strings.HasPrefix(name, "deepseek-v4-") {
			if options.Effort == "" || options.Effort == "none" {
				req.THINKING = common.RawMessage(`{"type":"disabled"}`)
				req.ReasoningEffort = ""
			}
		}
		if options.Tier != "" {
			tier, err := common.Marshal(options.Tier)
			if err != nil {
				return err
			}
			req.ServiceTier = tier
		}
		req.Messages = []dto.Message{{Role: "user", Content: prompt}}
		// The channel tester normally sets a tiny limit for its "hi" request.
		// Dubias leaves the completion budget to the model, including reasoning.
		req.MaxTokens = nil
		req.MaxCompletionTokens = nil
	case *dto.ClaudeRequest:
		req.ServiceTier = options.Tier
		if options.Effort == "none" {
			req.Thinking = &dto.Thinking{Type: "disabled"}
		} else if options.Effort != "" {
			req.Thinking = &dto.Thinking{Type: "adaptive"}
			effort, err := common.Marshal(map[string]string{"effort": options.Effort})
			if err != nil {
				return err
			}
			req.OutputConfig = effort
		}
		req.Messages = []dto.ClaudeMessage{{Role: "user", Content: prompt}}
		// Messages requires max_tokens; use the Dubias request budget.
		req.MaxTokens = new(uint(8192))
	case *dto.GeminiChatRequest:
		req.Contents = []dto.GeminiChatContent{{Role: "user", Parts: []dto.GeminiPart{{Text: prompt}}}}
		req.GenerationConfig.MaxOutputTokens = nil
		if options.Effort == "none" {
			req.GenerationConfig.ThinkingConfig = &dto.GeminiThinkingConfig{ThinkingBudget: new(int)}
		} else if options.Effort != "" {
			req.GenerationConfig.ThinkingConfig = &dto.GeminiThinkingConfig{ThinkingLevel: strings.ToUpper(options.Effort)}
		}
	default:
		return errors.New("unsupported fingerprint endpoint")
	}
	return nil
}

// Extract visible text only. In particular, do not count digits in reasoning,
// usage, timestamps, or the full response repeated in a terminal SSE event.
func fingerprintText(body []byte) string {
	var text strings.Builder
	if bytes.HasPrefix(bytes.TrimSpace(body), []byte("{")) {
		var reply struct {
			Output []struct {
				Type    string
				Content []struct{ Type, Text string }
			}
			Content []struct{ Type, Text string }
		}
		if common.Unmarshal(body, &reply) == nil {
			for _, msg := range reply.Output {
				if msg.Type == "message" {
					for _, part := range msg.Content {
						if part.Type == "output_text" {
							text.WriteString(part.Text)
						}
					}
				}
			}
			for _, part := range reply.Content {
				if part.Type == "text" {
					text.WriteString(part.Text)
				}
			}
			if text.Len() > 0 {
				return text.String()
			}
		}
	}
	for line := range bytes.SplitSeq(body, []byte("\n")) {
		line = bytes.TrimSpace(line)
		if len(line) == 0 {
			continue
		}
		if data, ok := bytes.CutPrefix(line, []byte("data:")); ok {
			line = bytes.TrimSpace(data)
		}
		if len(line) == 0 || line[0] != '{' {
			continue
		}
		var frame struct {
			Type    string            `json:"type"`
			Delta   common.RawMessage `json:"delta"`
			Choices []struct {
				Delta struct {
					Content string `json:"content"`
				} `json:"delta"`
				Message struct {
					Content string `json:"content"`
				} `json:"message"`
			} `json:"choices"`
			Candidates []struct {
				Content struct {
					Parts []struct {
						Text    string `json:"text"`
						Thought bool   `json:"thought"`
					} `json:"parts"`
				} `json:"content"`
			} `json:"candidates"`
		}
		if common.Unmarshal(line, &frame) != nil {
			continue
		}
		switch frame.Type {
		case "response.output_text.delta":
			var delta string
			if common.Unmarshal(frame.Delta, &delta) == nil {
				text.WriteString(delta)
			}
		case "content_block_delta":
			var delta struct {
				Text string `json:"text"`
			}
			if common.Unmarshal(frame.Delta, &delta) == nil {
				text.WriteString(delta.Text)
			}
		default:
			if len(frame.Choices) > 0 {
				text.WriteString(frame.Choices[0].Delta.Content)
				text.WriteString(frame.Choices[0].Message.Content)
			}
			if len(frame.Candidates) > 0 {
				for _, p := range frame.Candidates[0].Content.Parts {
					if !p.Thought {
						text.WriteString(p.Text)
					}
				}
			}
		}
	}
	return text.String()
}

func (r *fingerprintReport) probe(ctx context.Context, userID int, options fingerprintOptions, s fingerprintSample, update func(fingerprintSample)) {
	defer func() {
		if recover() != nil {
			s.Status = "failed"
		}
		update(s)
	}()
	s.Status = "failed"
	ch, err := model.GetChannelById(r.ChannelID, true)
	if err != nil || ch.Status != common.ChannelStatusEnabled || !slices.Contains(ch.GetModels(), r.Model) || !slices.Contains(fingerprintEndpoints(ch, r.Model), r.Endpoint) {
		return
	}
	sampleCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	start := time.Now()
	var first, last, sent time.Time
	var output strings.Builder
	measure := func() {
		s.Text = output.String()
		s.Count = len(lmfpd.ParseNumbers(s.Text))
		if seconds := last.Sub(first).Seconds(); seconds > 0 {
			s.Speed = float64(max(0, service.CountTokenInput(s.Text, r.Model)-1)) / seconds
		}
	}
	s.Status = "waiting"
	update(s)
	probe := &fingerprintProbe{options: options, prompt: s.Prompt, onText: func(delta string) {
		if output.Len()+len(delta) > 64<<10 {
			cancel()
			return
		}
		last = time.Now()
		if first.IsZero() {
			first = last
			ms := first.Sub(start).Milliseconds()
			s.FirstToken = &ms
			s.Status = "streaming"
		}
		output.WriteString(delta)
		if last.Sub(sent) >= 150*time.Millisecond {
			sent = last
			measure()
			update(s)
		}
	}}
	result := runChannelProbe(sampleCtx, ch, userID, r.Model, string(r.Endpoint), options.streaming(), probe)
	if output.Len() == 0 && len(result.body) > 0 {
		text := fingerprintText(result.body)
		if len(text) <= 64<<10 {
			output.WriteString(text)
		}
	}
	measure()
	if !options.streaming() && time.Since(start) > 0 {
		s.Speed = float64(service.CountTokenInput(s.Text, r.Model)) / time.Since(start).Seconds()
	}
	if result.localErr != nil || result.newAPIError != nil || sampleCtx.Err() != nil || s.Count == 0 {
		s.Status = "failed"
		return
	}
	s.Status = "complete"
}

func prepareFingerprintSamples(plan fingerprintPlan) ([]fingerprintSample, error) {
	if plan.Retry != nil {
		samples := retrySamples(plan)
		if samples == nil {
			return nil, errors.New("Sample expired. Run a new test.")
		}
		return samples, nil
	}
	challenges, err := lmfpd.GenerateChallenges(3)
	if err != nil {
		return nil, err
	}
	samples := make([]fingerprintSample, len(challenges))
	for i, c := range challenges {
		samples[i] = fingerprintSample{Prompt: c.Prompt, Expected: c.ExpectedCount, Status: "queued"}
	}
	return samples, nil
}

func (r *fingerprintReport) sample(ctx context.Context, detector *lmfpd.Detector, userID int, live *fingerprintStream, samples []fingerprintSample, advance func(int)) {
	live.publish(r.fingerprintTarget, samples)
	type change struct {
		index  int
		sample fingerprintSample
	}
	updates := make(chan change, 6)
	active := 0
	start := func(i int) {
		active++
		sample := samples[i]
		go r.probe(ctx, userID, live.options, sample, func(v fingerprintSample) { updates <- change{i, v} })
	}
	for i, s := range samples {
		if s.Status == "queued" {
			start(i)
		}
	}
	for active > 0 || !live.sealIfIdle() {
		select {
		case i := <-live.retries:
			samples[i] = resetFingerprintSample(samples[i])
			live.publish(r.fingerprintTarget, samples)
			start(i)
		case change := <-updates:
			samples[change.index] = change.sample
			live.publish(r.fingerprintTarget, samples)
			if change.sample.Status == "complete" || change.sample.Status == "failed" {
				active--
				advance(3 - active)
			}
		}
	}
	outputs := make([]lmfpd.Output, 0, len(samples))
	for _, sample := range samples {
		out := lmfpd.Output{ExpectedCount: sample.Expected}
		if sample.Status == "complete" {
			out.Text = sample.Text
		}
		outputs = append(outputs, out)
	}
	analysis, err := detector.Analyze(outputs, false)
	if err != nil {
		r.Decision = "failed"
		return
	}
	r.Decision = analysis.Decision
	r.Used = analysis.UsedOutputs
	r.Consistency = matchFingerprint(r.Model, analysis)
	r.Matches = analysis.Results[:min(5, len(analysis.Results))]
	for i, d := range analysis.Diagnostics {
		if d.Accepted {
			r.Numbers += min(d.ParsedNumbers, outputs[i].ExpectedCount)
		}
		if !d.Accepted || analysis.Decision == "not_model" {
			samples[i].Status = "failed"
		}
	}
	live.publish(r.fingerprintTarget, samples)
}

// Use the full bank before cutting the ranking down to the five displayed
// candidates. An unknown model is not evidence of a mismatch.
func matchFingerprint(name string, analysis *lmfpd.Analysis) string {
	if analysis.Decision != "scored" || analysis.UsedOutputs != 3 {
		return "unknown"
	}
	name = strings.ToLower(strings.TrimSpace(name))
	if _, id, ok := strings.Cut(name, "/"); ok {
		name = id
	}
	for i, candidate := range analysis.Results {
		found := strings.EqualFold(name, candidate.Model)
		// Dubias can group aliases under one reference, e.g. gpt-6-astra/6.1-sol.
		prefix, _, _ := strings.Cut(candidate.Model, "-")
		for alias := range strings.SplitSeq(candidate.DisplayName, "/") {
			alias = strings.TrimSpace(alias)
			if strings.EqualFold(name, alias) || (len(alias) > 0 && alias[0] >= '0' && alias[0] <= '9' && strings.EqualFold(name, prefix+"-"+alias)) {
				found = true
			}
		}
		if found {
			if i == 0 {
				return "match"
			}
			return "mismatch"
		}
	}
	return "unknown"
}
