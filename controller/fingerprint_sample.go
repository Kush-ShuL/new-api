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
)

func setFingerprintChallenge(request dto.Request, prompt string) error {
	limit := uint(4096)
	switch req := request.(type) {
	case *dto.OpenAIResponsesRequest:
		input, err := common.Marshal([]map[string]string{{"role": "user", "content": prompt}})
		if err != nil {
			return err
		}
		req.Input = input
		req.Store = common.RawMessage("false")
		req.MaxOutputTokens = &limit
	case *dto.GeneralOpenAIRequest:
		req.Messages = []dto.Message{{Role: "user", Content: prompt}}
		req.MaxTokens = &limit
		if dto.IsOpenAIReasoningOModel(req.Model) {
			req.MaxTokens = nil
			req.MaxCompletionTokens = &limit
		}
	case *dto.ClaudeRequest:
		req.Messages = []dto.ClaudeMessage{{Role: "user", Content: prompt}}
		req.MaxTokens = &limit
	case *dto.GeminiChatRequest:
		req.Contents = []dto.GeminiChatContent{{Role: "user", Parts: []dto.GeminiPart{{Text: prompt}}}}
		req.GenerationConfig.MaxOutputTokens = &limit
	default:
		return errors.New("unsupported fingerprint endpoint")
	}
	return nil
}

// Extract visible text only. In particular, do not count digits in reasoning,
// usage, timestamps, or the full response repeated in a terminal SSE event.
func fingerprintText(body []byte) string {
	var text strings.Builder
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

func (r *fingerprintReport) sample(ctx context.Context, detector *lmfpd.Detector, userID int, advance func()) {
	challenges, err := lmfpd.GenerateChallenges(3)
	if err != nil {
		return
	}
	outputs := make([]lmfpd.Output, 0, 3)
	for _, challenge := range challenges {
		if ctx.Err() != nil {
			return
		}
		ch, err := model.GetChannelById(r.ChannelID, true)
		if err != nil || ch.Status != common.ChannelStatusEnabled || !slices.Contains(ch.GetModels(), r.Model) || fingerprintEndpoint(ch, r.Model) != r.Endpoint {
			r.Decision = "unavailable"
			return
		}
		sampleCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
		result := runChannelProbe(sampleCtx, ch, userID, r.Model, string(r.Endpoint), true, challenge.Prompt)
		cancel()
		if result.localErr == nil && result.newAPIError == nil {
			text := fingerprintText(result.body)
			outputs = append(outputs, lmfpd.Output{Text: text, ExpectedCount: challenge.ExpectedCount})
		}
		advance()
	}
	if len(outputs) == 0 {
		return
	}
	analysis, err := detector.Analyze(outputs, false)
	if err != nil {
		return
	}
	r.Decision = analysis.Decision
	r.Used = analysis.UsedOutputs
	r.Consistency = matchFingerprint(r.Model, analysis)
	r.Matches = analysis.Results[:min(5, len(analysis.Results))]
	for i, diagnostic := range analysis.Diagnostics {
		if diagnostic.Accepted {
			r.Numbers += min(diagnostic.ParsedNumbers, outputs[i].ExpectedCount)
		}
	}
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
