package controller

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	lmfpd "github.com/Ikaleio/dubias/sdk/go"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relay/channel/ali"
	"github.com/QuantumNous/new-api/relay/channel/cloudflare"
	"github.com/QuantumNous/new-api/relay/channel/openai"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/model_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/samber/lo"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func convertChatCompatibilityRequest(t *testing.T, request *dto.GeneralOpenAIRequest, channelType int, mapping map[string]string) []byte {
	t.Helper()
	oldMode := gin.Mode()
	gin.SetMode(gin.TestMode)
	t.Cleanup(func() { gin.SetMode(oldMode) })
	settings := model_setting.GetGlobalSettings()
	oldPassThrough, oldBlacklist := settings.PassThroughRequestEnabled, settings.ThinkingModelBlacklist
	oldEffortTailModels := settings.EffortTailModelIDs
	settings.PassThroughRequestEnabled = false
	settings.ThinkingModelBlacklist = nil
	settings.EffortTailModelIDs = []string{"gpt-5.1-codex-max"}
	t.Cleanup(func() {
		settings.PassThroughRequestEnabled = oldPassThrough
		settings.ThinkingModelBlacklist = oldBlacklist
		settings.EffortTailModelIDs = oldEffortTailModels
	})

	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/v1/chat/completions", nil)
	if mapping != nil {
		encoded, err := common.Marshal(mapping)
		require.NoError(t, err)
		c.Set("model_mapping", string(encoded))
	}
	info := &relaycommon.RelayInfo{
		OriginModelName: request.Model,
		Request:         request,
		RelayFormat:     types.RelayFormatOpenAI,
		IsStream:        request.IsStream(nil),
		ChannelMeta: &relaycommon.ChannelMeta{
			ChannelType:          channelType,
			UpstreamModelName:    request.Model,
			SupportStreamOptions: true,
		},
	}
	require.NoError(t, helper.ModelMappedHelper(c, info, request))
	require.NoError(t, helper.ApplyReasoningModelSuffix(c, info, request))
	var converted any
	var err error
	if channelType == constant.ChannelTypeAli {
		converted, err = (&ali.Adaptor{}).ConvertOpenAIRequest(c, info, request)
	} else {
		converted, err = (&openai.Adaptor{}).ConvertOpenAIRequest(c, info, request)
	}
	require.NoError(t, err)
	encoded, err := common.Marshal(converted)
	require.NoError(t, err)
	return encoded
}

func TestFingerprintRequestBudget(t *testing.T) {
	for _, format := range []constant.EndpointType{constant.EndpointTypeOpenAI, constant.EndpointTypeOpenAIResponse, constant.EndpointTypeGemini, constant.EndpointTypeAnthropic} {
		request := buildTestRequest("deepseek-flash", string(format), &model.Channel{}, true)
		require.NoError(t, setFingerprintChallenge(request, "Pick numbers", fingerprintOptions{}))
		switch req := request.(type) {
		case *dto.GeneralOpenAIRequest:
			assert.Nil(t, req.MaxTokens)
			assert.Nil(t, req.MaxCompletionTokens)
			assert.JSONEq(t, `{"type":"disabled"}`, string(req.THINKING))
		case *dto.OpenAIResponsesRequest:
			assert.Nil(t, req.MaxOutputTokens)
		case *dto.GeminiChatRequest:
			assert.Nil(t, req.GenerationConfig.MaxOutputTokens)
		case *dto.ClaudeRequest:
			require.NotNil(t, req.MaxTokens)
			assert.Equal(t, uint(8192), *req.MaxTokens)
		}
	}
}

func TestFingerprintConsistency(t *testing.T) {
	analysis := &lmfpd.Analysis{Decision: "scored", UsedOutputs: 3, Results: []lmfpd.AnalysisResult{
		{Model: "gpt-6-astra", DisplayName: "gpt-6-astra/6.1-sol"}, {Model: "gpt-6-luna"},
	}}
	assert.Equal(t, "match", matchFingerprint("OpenAI/GPT-6.1-Sol", analysis))
	assert.Equal(t, "mismatch", matchFingerprint("gpt-6-luna", analysis))
	assert.Equal(t, "unknown", matchFingerprint("absent-from-bank", analysis))
	analysis.Decision = "partial"
	assert.Equal(t, "unknown", matchFingerprint("gpt-6-astra", analysis))
}

func TestFingerprintStreamContent(t *testing.T) {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	var output strings.Builder
	w := &fingerprintWriter{ResponseWriter: c.Writer, body: recorder.Body, onText: func(delta string) { output.WriteString(delta) }}
	_, _ = w.WriteString("data: {\"type\":\"response.output_text.delta\",\"delta\":\"42 \"}\n\ndata: {")
	w.Flush()
	require.Equal(t, "42 ", output.String())
	_, _ = w.WriteString("\"type\":\"response.output_text.delta\",\"delta\":\"17\"}\n\n")
	w.Flush()
	w.Flush()
	require.Equal(t, "42 17", output.String())
	for _, stream := range []string{
		"data: {\"type\":\"response.output_text.delta\",\"delta\":\"42 17\"}\n\ndata: {\"type\":\"response.completed\",\"response\":{\"output_text\":\"42 17\"}}",
		"data: {\"type\":\"content_block_delta\",\"delta\":{\"thinking\":\"33\"}}\ndata: {\"type\":\"content_block_delta\",\"delta\":{\"text\":\"42 17\"}}",
		"data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"77\",\"content\":\"42 17\"}}],\"usage\":{\"total_tokens\":44}}",
		"data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"65\",\"thought\":true},{\"text\":\"42 17\"}]}}]}",
	} {
		assert.Equal(t, "42 17", fingerprintText([]byte(stream)))
	}
}

func TestFingerprintSnapshotBeforeCompletion(t *testing.T) {
	live := newFingerprintStream(t.Name(), fingerprintOptions{})
	samples, err := prepareFingerprintSamples(fingerprintPlan{})
	require.NoError(t, err)
	live.publish(fingerprintTarget{ChannelID: 2, Model: "sample"}, samples)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Params = gin.Params{{Key: "task_id", Value: t.Name()}}
	c.Request = httptest.NewRequest(http.MethodGet, "/?snapshot=1", nil)
	StreamFingerprints(c)
	var snapshot struct {
		Frames []fingerprintFrame
		Done   bool
	}
	require.NoError(t, common.DecodeJson(recorder.Body, &snapshot))
	require.False(t, snapshot.Done)
	require.Len(t, snapshot.Frames, 1)
	require.Len(t, snapshot.Frames[0].Samples, 3)
	for _, v := range snapshot.Frames[0].Samples {
		assert.NotEmpty(t, v.Prompt)
		assert.Empty(t, v.Text)
		assert.Equal(t, "queued", v.Status)
	}
	live.finish()
}

func TestFingerprintRetry(t *testing.T) {
	target := fingerprintTarget{ChannelID: 1, Model: "example"}
	live := newFingerprintStream(t.Name(), fingerprintOptions{})
	samples := []fingerprintSample{{Status: "complete", Text: "1"}, {Status: "failed", Prompt: "choose", Text: "error", Expected: 312}, {Status: "complete", Text: "3"}}
	live.publish(target, samples)
	plan := fingerprintPlan{Targets: []fingerprintTarget{target}, Retry: &fingerprintRetry{TaskID: t.Name(), Index: 1}}
	require.Nil(t, retrySamples(plan))
	live.finish()
	assert.Equal(t, []fingerprintSample{samples[0], {Status: "queued", Prompt: "choose", Expected: 312}, samples[2]}, retrySamples(plan))
	plan.Retry.Index = 2
	assert.Nil(t, retrySamples(plan))
}

func TestFingerprintScoringWithDownloadedBank(t *testing.T) {
	cache := os.Getenv("TEST_DUBIAS_CACHE")
	if cache == "" {
		t.Skip("set TEST_DUBIAS_CACHE to a downloaded detector cache")
	}
	detector, err := lmfpd.Load(t.Context(), lmfpd.LoadOptions{Cache: cache})
	require.NoError(t, err)
	previousTimeout := constant.StreamingTimeout
	constant.StreamingTimeout = 30
	t.Cleanup(func() { constant.StreamingTimeout = previousTimeout })
	userID := setupChannelCreateTest(t)
	fetch := system_setting.GetFetchSetting()
	previous := *fetch
	previousRatios := ratio_setting.ModelRatio2JSONString()
	t.Cleanup(func() {
		*fetch = previous
		require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(previousRatios))
	})
	fetch.AllowPrivateIp = true
	fetch.AllowedPorts = []string{"1-65535"}
	service.InitHttpClient()
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"gpt-4o-mini":1}`))
	started := make(chan struct{}, 2)
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		var body dto.GeneralOpenAIRequest
		assert.NoError(t, common.DecodeJson(req.Body, &body))
		assert.NotEmpty(t, body.Messages)
		assert.Contains(t, fmt.Sprint(body.Messages), "355")
		assert.Nil(t, body.MaxTokens)
		assert.Nil(t, body.MaxCompletionTokens)
		if strings.Contains(fmt.Sprint(body.Messages), "retry") {
			started <- struct{}{}
			select {
			case <-release:
			case <-req.Context().Done():
				return
			}
		}
		w.Header().Set("Content-Type", "text/event-stream")
		for i := range 400 {
			// Alternate low and high picks to exercise the ranked path as
			// opposed to the detector's rejection of arithmetic progressions.
			pick := (i*i+31*i+17)%155 + 1 + 190*(i%2)
			_, _ = fmt.Fprintf(w, "data: {\"id\":\"test\",\"model\":\"gpt-4o-mini\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"%d \"}}]}\n\n", pick)
		}
		_, _ = io.WriteString(w, "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":31,\"completion_tokens\":800,\"total_tokens\":831}}\n\ndata: [DONE]\n\n")
	}))
	defer server.Close()
	ch := model.Channel{Name: "probe", Status: common.ChannelStatusEnabled, Type: constant.ChannelTypeOpenAI, BaseURL: &server.URL, Key: "test", Models: "gpt-4o-mini"}
	require.NoError(t, model.DB.Create(&ch).Error)
	report := fingerprintReport{fingerprintChoice: fingerprintChoice{fingerprintTarget: fingerprintTarget{ch.Id, ch.Models}, Endpoint: constant.EndpointTypeOpenAI}}
	completed := 0
	live := &fingerprintStream{}
	samples, err := prepareFingerprintSamples(fingerprintPlan{})
	require.NoError(t, err)
	report.sample(t.Context(), detector, userID, live, samples, func(n int) { completed = n })
	frames, _, _ := live.snapshot()
	require.Len(t, frames, 1)
	require.Len(t, frames[0].Samples, 3)
	for _, sample := range frames[0].Samples {
		assert.NotEmpty(t, sample.Prompt)
		assert.Equal(t, "complete", sample.Status)
		assert.Equal(t, 400, sample.Count)
		assert.NotNil(t, sample.FirstToken)
	}
	require.Equal(t, 3, completed)
	assert.Equal(t, 3, report.Used)
	assert.Greater(t, report.Numbers, 600)
	assert.NotEmpty(t, report.Matches)
	t.Run("failed slots can run concurrently", func(t *testing.T) {
		live := newFingerprintStream(t.Name(), fingerprintOptions{})
		retry := []fingerprintSample{{Prompt: "retry 355", Expected: 300, Status: "queued"}, {Prompt: "retry 355", Expected: 300, Status: "failed"}, frames[0].Samples[2]}
		finished := make(chan struct{})
		ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
		defer cancel()
		go func() {
			defer close(finished)
			report.sample(ctx, detector, userID, live, retry, func(int) {})
		}()
		select {
		case <-started:
		case <-ctx.Done():
			t.Fatal("first retry did not start")
		}
		require.True(t, live.queueRetry(report.fingerprintTarget, 1, false))
		assert.False(t, live.queueRetry(report.fingerprintTarget, 1, false))
		assert.False(t, live.queueRetry(report.fingerprintTarget, 2, false))
		select {
		case <-started:
		case <-ctx.Done():
			t.Fatal("second retry blocked on the first")
		}
		close(release)
		<-finished
		assert.Equal(t, 3, report.Used)
		assert.Equal(t, frames[0].Samples[2], retry[2])
	})
}

func TestChannelTestOpenAIChatCompatibility(t *testing.T) {
	for _, tt := range []struct {
		name        string
		model       string
		upstream    string
		endpoint    string
		channelType int
		stream      bool
		wantLimit   string
	}{
		{name: "GPT6 automatic", model: "gpt-6-astra", upstream: "gpt-6-astra", channelType: constant.ChannelTypeOpenAI, wantLimit: "max_completion_tokens"},
		{name: "GPT6 explicit Azure stream", model: "gpt-6-astra", upstream: "gpt-6-astra", endpoint: string(constant.EndpointTypeOpenAI), channelType: constant.ChannelTypeAzure, stream: true, wantLimit: "max_completion_tokens"},
		{name: "GPT6 sol", model: "gpt-6-sol", upstream: "gpt-6-sol", channelType: constant.ChannelTypeOpenAI, wantLimit: "max_completion_tokens"},
		{name: "GPT6 luna", model: "gpt-6-luna", upstream: "gpt-6-luna", channelType: constant.ChannelTypeOpenAI, wantLimit: "max_completion_tokens"},
		{name: "GPT6.1 sol", model: "gpt-6.1-sol", upstream: "gpt-6.1-sol", channelType: constant.ChannelTypeOpenAI, wantLimit: "max_completion_tokens"},
		{name: "GPT6.1 terra", model: "gpt-6.1-terra", upstream: "gpt-6.1-terra", channelType: constant.ChannelTypeOpenAI, wantLimit: "max_completion_tokens"},
		{name: "GPT6.2 astra", model: "gpt-6.2-astra", upstream: "gpt-6.2-astra", channelType: constant.ChannelTypeOpenAI, wantLimit: "max_completion_tokens"},
		{name: "GPT6.3 astra", model: "gpt-6.3-astra", upstream: "gpt-6.3-astra", channelType: constant.ChannelTypeOpenAI, wantLimit: "max_completion_tokens"},
		{name: "alias maps to GPT6", model: "customer-model", upstream: "gpt-6-astra", channelType: constant.ChannelTypeOpenAI, wantLimit: "max_completion_tokens"},
		{name: "GPT5 alias maps to Qwen", model: "gpt-5.6-luna", upstream: "qwen-turbo", channelType: constant.ChannelTypeAli, wantLimit: "max_tokens"},
		{name: "GPT5 stream", model: "gpt-5.6-luna", upstream: "gpt-5.6-luna", channelType: constant.ChannelTypeOpenAI, stream: true, wantLimit: "max_completion_tokens"},
		{name: "GPT4 explicit", model: "gpt-4.1", upstream: "gpt-4.1", endpoint: string(constant.EndpointTypeOpenAI), channelType: constant.ChannelTypeOpenAI, wantLimit: "max_tokens"},
		{name: "o series", model: "o3-mini", upstream: "o3-mini", channelType: constant.ChannelTypeAzure, wantLimit: "max_completion_tokens"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			request, ok := buildTestRequest(tt.model, tt.endpoint, &model.Channel{}, tt.stream).(*dto.GeneralOpenAIRequest)
			require.True(t, ok)
			encoded := convertChatCompatibilityRequest(t, request, tt.channelType, map[string]string{tt.model: tt.upstream})
			want := map[string]any{
				"model":      tt.upstream,
				"messages":   []dto.Message{{Role: "user", Content: "hi"}},
				"stream":     tt.stream,
				tt.wantLimit: 16,
			}
			if tt.stream {
				want["stream_options"] = map[string]any{"include_usage": true}
			}
			wantJSON, err := common.Marshal(want)
			require.NoError(t, err)
			assert.JSONEq(t, string(wantJSON), string(encoded))
		})
	}
}

func TestOpenAIChatSamplingCompatibility(t *testing.T) {
	const sampling = `{"temperature":0.2,"top_p":0.8,"logprobs":true,"top_logprobs":5}`
	for _, tt := range []struct {
		name       string
		model      string
		effort     string
		reasoning  string
		mapping    map[string]string
		zeroValues bool
		wantModel  string
		wantEffort string
		wantRole   string
		wantParams string
	}{
		{name: "GPT5.1 explicit none", model: "gpt-5.1", effort: "none", wantEffort: "none", wantRole: "developer", wantParams: sampling},
		{name: "GPT5.2 default none", model: "gpt-5.2", wantRole: "developer", wantParams: sampling},
		{name: "GPT5.2 dated snapshot", model: "gpt-5.2-2025-12-11", wantRole: "developer", wantParams: sampling},
		{name: "GPT5.4 reasoning", model: "gpt-5.4", effort: "high", wantEffort: "high", wantRole: "developer", wantParams: `{}`},
		{name: "GPT5.4 snapshot none", model: "gpt-5.4-2026-03-05", effort: "none", wantEffort: "none", wantRole: "developer", wantParams: sampling},
		{name: "explicit zero values", model: "gpt-5.4", effort: "none", zeroValues: true, wantEffort: "none", wantRole: "developer", wantParams: `{"temperature":0,"top_p":0,"logprobs":false}`},
		{name: "GPT5 original", model: "gpt-5", wantRole: "developer", wantParams: `{}`},
		{name: "GPT5.6 existing policy", model: "gpt-5.6-luna", wantRole: "developer", wantParams: `{}`},
		{name: "pro variant", model: "gpt-5.2-pro-2025-12-11", wantRole: "developer", wantParams: `{}`},
		{name: "chat variant", model: "gpt-5.2-chat-latest", wantRole: "developer", wantParams: `{}`},
		{name: "codex model name keeps max", model: "gpt-5.1-codex-max", wantRole: "developer", wantParams: `{}`},
		{name: "GPT6", model: "gpt-6-astra", wantRole: "developer", wantParams: `{}`},
		{name: "GPT6 snapshot", model: "gpt-6-astra-2026-09-03", wantRole: "developer", wantParams: `{}`},
		{name: "GPT6 effort suffix", model: "gpt-6-astra-high", wantModel: "gpt-6-astra", wantEffort: "high", wantRole: "developer", wantParams: `{}`},
		{name: "GPT6 sol none keeps sampling", model: "gpt-6-sol", wantRole: "developer", wantParams: sampling},
		{name: "GPT6 luna effort drops sampling", model: "gpt-6-luna-high", wantModel: "gpt-6-luna", wantEffort: "high", wantRole: "developer", wantParams: `{}`},
		{name: "GPT6.1 sol drops sampling", model: "gpt-6.1-sol", wantRole: "developer", wantParams: `{}`},
		{name: "GPT6.1 terra default drops sampling", model: "gpt-6.1-terra", wantRole: "developer", wantParams: `{}`},
		{name: "GPT6.1 terra none keeps sampling", model: "gpt-6.1-terra", effort: "none", wantEffort: "none", wantRole: "developer", wantParams: sampling},
		{name: "GPT6.2 sol drops sampling", model: "gpt-6.2-sol", wantRole: "developer", wantParams: `{}`},
		{name: "GPT6.3 astra drops sampling", model: "gpt-6.3-astra", wantRole: "developer", wantParams: `{}`},
		{name: "none effort suffix", model: "gpt-5.2-none", wantModel: "gpt-5.2", wantEffort: "none", wantRole: "developer", wantParams: sampling},
		{name: "modifier overrides explicit effort", model: "gpt-5.2@thinking:off", effort: "high", wantModel: "gpt-5.2", wantEffort: "none", wantRole: "developer", wantParams: sampling},
		{name: "mapped modifier wins", model: "customer-model@thinking:off", mapping: map[string]string{"customer-model": "gpt-5.2@effort:high"}, wantModel: "gpt-5.2", wantEffort: "high", wantRole: "developer", wantParams: `{}`},
		{name: "nested reasoning disabled", model: "gpt-5.2", reasoning: `{"enabled":false}`, wantEffort: "none", wantRole: "developer", wantParams: sampling},
		{name: "o1 mini role exception", model: "o1-mini", wantRole: "system", wantParams: `{"top_p":0.8,"logprobs":true,"top_logprobs":5}`},
		{name: "GPT4 unchanged", model: "gpt-4.1", wantRole: "system", wantParams: sampling},
		{name: "future model unchanged", model: "gpt-7", wantRole: "system", wantParams: sampling},
	} {
		t.Run(tt.name, func(t *testing.T) {
			request := &dto.GeneralOpenAIRequest{
				Model: tt.model,
				Messages: []dto.Message{
					{Role: "system", Content: "first instruction"},
					{Role: "system", Content: "second instruction"},
					{Role: "user", Content: "hi"},
				},
				ReasoningEffort: tt.effort,
			}
			require.NoError(t, common.UnmarshalJsonStr(sampling, request))
			if tt.reasoning != "" {
				request.Reasoning = []byte(tt.reasoning)
			}
			if tt.zeroValues {
				request.Temperature = lo.ToPtr(0.0)
				request.TopP = lo.ToPtr(0.0)
				request.LogProbs = lo.ToPtr(false)
				request.TopLogProbs = nil
			}
			encoded := convertChatCompatibilityRequest(t, request, constant.ChannelTypeOpenAI, tt.mapping)
			var want map[string]any
			require.NoError(t, common.UnmarshalJsonStr(tt.wantParams, &want))
			want["model"] = tt.model
			if tt.wantModel != "" {
				want["model"] = tt.wantModel
			}
			want["messages"] = []dto.Message{
				{Role: tt.wantRole, Content: "first instruction"},
				{Role: "system", Content: "second instruction"},
				{Role: "user", Content: "hi"},
			}
			if tt.wantEffort != "" {
				want["reasoning_effort"] = tt.wantEffort
			}
			wantJSON, err := common.Marshal(want)
			require.NoError(t, err)
			assert.JSONEq(t, string(wantJSON), string(encoded))
		})
	}
}

func TestOpenAIChatTokenLimitCompatibility(t *testing.T) {
	for _, modelName := range []string{"gpt-5", "o3-mini", "gpt-6-astra"} {
		for _, tt := range []struct {
			name  string
			input string
			want  string
		}{
			{name: "omitted", input: `{}`, want: `{}`},
			{name: "legacy only", input: `{"max_tokens":100}`, want: `{"max_completion_tokens":100}`},
			{name: "completion only", input: `{"max_completion_tokens":50}`, want: `{"max_completion_tokens":50}`},
			{name: "both positive stay present", input: `{"max_tokens":100,"max_completion_tokens":50}`, want: `{"max_tokens":100,"max_completion_tokens":50}`},
			{name: "zero completion falls back", input: `{"max_tokens":100,"max_completion_tokens":0}`, want: `{"max_completion_tokens":100}`},
			{name: "legacy zero stays present", input: `{"max_tokens":0}`, want: `{"max_tokens":0}`},
			{name: "completion zero stays present", input: `{"max_completion_tokens":0}`, want: `{"max_completion_tokens":0}`},
			{name: "both zero stay present", input: `{"max_tokens":0,"max_completion_tokens":0}`, want: `{"max_tokens":0,"max_completion_tokens":0}`},
		} {
			t.Run(modelName+"/"+tt.name, func(t *testing.T) {
				request := &dto.GeneralOpenAIRequest{Model: modelName, Messages: []dto.Message{{Role: "user", Content: "hi"}}}
				require.NoError(t, common.UnmarshalJsonStr(tt.input, request))
				encoded := convertChatCompatibilityRequest(t, request, constant.ChannelTypeOpenAI, nil)
				want := dto.GeneralOpenAIRequest{Model: modelName, Messages: []dto.Message{{Role: "user", Content: "hi"}}}
				require.NoError(t, common.UnmarshalJsonStr(tt.want, &want))
				wantJSON, err := common.Marshal(want)
				require.NoError(t, err)
				assert.JSONEq(t, string(wantJSON), string(encoded))
			})
		}
	}
}

func TestDirectOpenAIResponsesKeepsExistingParameters(t *testing.T) {
	const body = `{"model":"gpt-6-astra","input":"hi","max_output_tokens":100,"temperature":0.2,"top_p":0.8,"top_logprobs":5,"include":["message.output_text.logprobs"],"reasoning":{"effort":"high"}}`
	var request dto.OpenAIResponsesRequest
	require.NoError(t, common.UnmarshalJsonStr(body, &request))
	info := &relaycommon.RelayInfo{
		OriginModelName: "gpt-6-astra",
		RelayFormat:     types.RelayFormatOpenAIResponses,
		ChannelMeta: &relaycommon.ChannelMeta{
			ChannelType:       constant.ChannelTypeOpenAI,
			UpstreamModelName: "gpt-6-astra",
		},
	}
	converted, err := (&openai.Adaptor{}).ConvertOpenAIResponsesRequest(nil, info, request)
	require.NoError(t, err)
	encoded, err := common.Marshal(converted)
	require.NoError(t, err)
	assert.JSONEq(t, body, string(encoded))
}

func TestCloudflareEmbeddingResponseCompatibility(t *testing.T) {
	tests := []struct {
		name        string
		body        string
		forceFormat bool
		wantTokens  int
	}{
		{
			name:       "single embedding preserves upstream usage",
			body:       `{"object":"list","data":[{"object":"embedding","index":0,"embedding":[0.1,-0.2]}],"model":"@cf/baai/bge-large-en-v1.5","usage":{"prompt_tokens":8,"total_tokens":8}}`,
			wantTokens: 8,
		},
		{
			name:        "batch embeddings survive force format",
			body:        `{"object":"list","data":[{"object":"embedding","index":0,"embedding":[0.1,-0.2]},{"object":"embedding","index":1,"embedding":[0.3,0.4]}],"model":"@cf/baai/bge-large-en-v1.5","usage":{"prompt_tokens":16,"total_tokens":16},"extra":"preserved"}`,
			forceFormat: true,
			wantTokens:  16,
		},
		{
			name:       "base64 embedding is forwarded unchanged",
			body:       `{"object":"list","data":[{"object":"embedding","index":0,"embedding":"zczMPc3MTL4="}],"model":"@cf/baai/bge-large-en-v1.5","usage":{"prompt_tokens":5,"total_tokens":5}}`,
			wantTokens: 5,
		},
		{
			name:        "missing usage falls back to input estimate",
			body:        `{"object":"list","data":[{"object":"embedding","index":0,"embedding":[0.1,-0.2]}],"model":"@cf/baai/bge-large-en-v1.5"}`,
			forceFormat: true,
			wantTokens:  99,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/embeddings", nil)
			info := &relaycommon.RelayInfo{
				RelayMode:   relayconstant.RelayModeEmbeddings,
				RelayFormat: types.RelayFormatEmbedding,
				ChannelMeta: &relaycommon.ChannelMeta{
					ChannelType:       constant.ChannelCloudflare,
					UpstreamModelName: "@cf/baai/bge-large-en-v1.5",
					ChannelSetting:    dto.ChannelSettings{ForceFormat: tt.forceFormat},
				},
			}
			info.SetEstimatePromptTokens(99)
			resp := &http.Response{
				StatusCode: http.StatusOK,
				Header:     http.Header{"Content-Type": []string{"application/json"}},
				Body:       io.NopCloser(strings.NewReader(tt.body)),
			}

			usage, apiErr := (&cloudflare.Adaptor{}).DoResponse(c, resp, info)
			require.Nil(t, apiErr)
			require.IsType(t, &dto.Usage{}, usage)
			assert.Equal(t, &dto.Usage{PromptTokens: tt.wantTokens, TotalTokens: tt.wantTokens}, usage)
			assert.Equal(t, http.StatusOK, w.Code)
			assert.Equal(t, "application/json", w.Header().Get("Content-Type"))
			assert.JSONEq(t, tt.body, w.Body.String())
		})
	}
}

func TestChannelAutoEndpointResponsesPolicy(t *testing.T) {
	userID := setupChannelCreateTest(t)
	previousRatios := ratio_setting.ModelRatio2JSONString()
	t.Cleanup(func() { require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(previousRatios)) })
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"gpt-4o-mini":1,"gpt-4o":1}`))
	settings := model_setting.GetGlobalSettings()
	old := *settings
	fetch := system_setting.GetFetchSetting()
	priorFetch := *fetch
	t.Cleanup(func() {
		*settings = old
		*fetch = priorFetch
	})
	fetch.AllowPrivateIp = true
	fetch.AllowedPorts = []string{"1-65535"}
	service.InitHttpClient()
	settings.ChatCompletionsToResponsesPolicy = model_setting.ChatCompletionsToResponsesPolicy{
		Enabled: true, ChannelIDs: []int{7}, ModelPatterns: []string{"^gpt-4o-mini$"},
	}
	for _, tc := range []struct {
		name                    string
		id                      int
		model, endpoint         string
		globalPass, channelPass bool
		path                    string
	}{
		{"matching policy", 7, "gpt-4o-mini", "", false, false, "/v1/responses"},
		{"manual Responses", 8, "gpt-4o-mini", string(constant.EndpointTypeOpenAIResponse), false, false, "/v1/responses"},
		{"manual chat", 7, "gpt-4o-mini", string(constant.EndpointTypeOpenAI), false, false, "/v1/chat/completions"},
		{"other channel", 8, "gpt-4o-mini", "", false, false, "/v1/chat/completions"},
		{"other model", 7, "gpt-4o", "", false, false, "/v1/chat/completions"},
		{"global pass-through", 7, "gpt-4o-mini", "", true, false, "/v1/chat/completions"},
		{"channel pass-through", 7, "gpt-4o-mini", "", false, true, "/v1/chat/completions"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			settings.PassThroughRequestEnabled = tc.globalPass
			var paths []string
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				assert.Equal(t, http.MethodPost, r.Method)
				paths = append(paths, r.URL.Path)
				var body map[string]any
				assert.NoError(t, common.DecodeJson(r.Body, &body))
				assert.Equal(t, tc.model, body["model"])
				w.Header().Set("Content-Type", "application/json")
				if r.URL.Path == "/v1/responses" {
					assert.Contains(t, body, "input")
					assert.NotContains(t, body, "messages")
					_, _ = io.WriteString(w, `{"id":"resp_test","object":"response","status":"completed","model":"gpt-4o-mini","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"hi"}]}],"usage":{"input_tokens":1,"output_tokens":1,"total_tokens":2}}`)
					return
				}
				assert.Contains(t, body, "messages")
				w.WriteHeader(http.StatusNotFound)
				_, _ = io.WriteString(w, `{"error":{"code":"unsupported_endpoint","message":"use Responses"}}`)
			}))
			ch := &model.Channel{Id: tc.id, Type: constant.ChannelTypeOpenAI, BaseURL: &upstream.URL, Key: "test", Models: tc.model}
			if tc.channelPass {
				ch.Setting = lo.ToPtr(`{"pass_through_body_enabled":true}`)
			}
			result := testChannel(t.Context(), ch, userID, "", tc.endpoint, false)
			upstream.Close()
			require.Equal(t, []string{tc.path}, paths, "%v", result.localErr)
			if tc.path == "/v1/responses" {
				require.NoError(t, result.localErr)
				require.Nil(t, result.newAPIError)
			} else {
				require.Error(t, result.localErr)
			}
		})
	}
}
