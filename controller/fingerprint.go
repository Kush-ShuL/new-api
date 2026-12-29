package controller

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	lmfpd "github.com/Ikaleio/dubias/sdk/go"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

const fingerprintTask = "model_fingerprint"
const fingerprintOption = "ModelFingerprintSchedule"

type fingerprintTarget struct {
	ChannelID int    `json:"channel_id"`
	Model     string `json:"model"`
}
type fingerprintPlan struct {
	Targets []fingerprintTarget `json:"targets"`
	Hours   int                 `json:"hours"`
}

type fingerprintChoice struct {
	fingerprintTarget
	Channel  string                `json:"channel"`
	Icon     string                `json:"icon,omitempty"`
	Endpoint constant.EndpointType `json:"endpoint"`
}

func fingerprintEndpoint(ch *model.Channel, name string) constant.EndpointType {
	endpoints := common.GetEndpointTypesByChannelType(ch.Type, name)
	// The generic OpenAI default is Chat, but a model policy or the channel's
	// Chat-to-Responses rule can require the Responses endpoint instead.
	if ch.Type == constant.ChannelTypeOpenAI || ch.Type == constant.ChannelTypeAzure {
		if service.ShouldChatCompletionsUseResponsesGlobal(ch.Id, ch.Type, name) {
			endpoints = []constant.EndpointType{constant.EndpointTypeOpenAIResponse}
		} else if !slices.Contains(endpoints, constant.EndpointTypeOpenAIResponse) {
			endpoints = append(endpoints, constant.EndpointTypeOpenAIResponse)
		}
	}
	if constant.IsAdvancedCustomChannel(ch.Type) {
		config := ch.GetOtherSettings().AdvancedCustom
		if config == nil {
			return ""
		}
		endpoints = config.SupportedEndpointTypesForModel(name)
	}
	for _, ep := range endpoints {
		if !slices.Contains(providerTestEndpoints, ep) {
			continue
		}
		info, ok := common.GetDefaultEndpointInfo(ep)
		if ok && model.ModelAllowsEndpoint(name, http.MethodPost, strings.ReplaceAll(info.Path, "{model}", name)) {
			return ep
		}
	}
	return ""
}

// Read channel names and protocol settings without loading channel secrets.
func fingerprintChoices() ([]fingerprintChoice, error) {
	catalog := map[string]model.Pricing{}
	for _, p := range model.GetPricing() {
		if !p.HasCatalogRule || (p.ModelType != "" && p.ModelType != "chat") ||
			(len(p.InputModalities) > 0 && !slices.Contains(p.InputModalities, "text")) ||
			(len(p.OutputModalities) > 0 && !slices.Contains(p.OutputModalities, "text")) {
			continue
		}
		catalog[p.ModelName] = p
	}
	var channels []model.Channel
	if err := model.DB.Select("id", "name", "type", "models", "settings").Where("status = ?", common.ChannelStatusEnabled).Order("id").Find(&channels).Error; err != nil {
		return nil, err
	}
	choices := make([]fingerprintChoice, 0)
	for i := range channels {
		ch := &channels[i]
		seen := make(map[string]bool)
		for _, name := range ch.GetModels() {
			p, ok := catalog[name]
			if !ok || seen[name] {
				continue
			}
			seen[name] = true
			ep := fingerprintEndpoint(ch, name)
			if ep == "" {
				continue
			}
			choices = append(choices, fingerprintChoice{fingerprintTarget{ch.Id, name}, ch.Name, p.Icon, ep})
		}
	}
	return choices, nil
}

func currentFingerprintPlan() fingerprintPlan {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap[fingerprintOption]
	common.OptionMapRWMutex.RUnlock()
	var plan fingerprintPlan
	if raw == "" || common.UnmarshalJsonStr(raw, &plan) != nil || !plan.valid(true) {
		return fingerprintPlan{Targets: []fingerprintTarget{}}
	}
	return plan
}

func (p fingerprintPlan) valid(schedule bool) bool {
	if schedule {
		if !slices.Contains([]int{0, 1, 6, 12, 24, 168}, p.Hours) {
			return false
		}
	} else if p.Hours != 0 {
		return false
	}
	if len(p.Targets) > 10 || len(p.Targets) == 0 && (!schedule || p.Hours != 0) {
		return false
	}
	for i, t := range p.Targets {
		if t.ChannelID <= 0 || t.Model == "" || slices.Contains(p.Targets[:i], t) {
			return false
		}
	}
	return true
}

func GetFingerprints(c *gin.Context) {
	choices, err := fingerprintChoices()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if c.Query("view") == "overview" {
		events, err := fingerprintCalendar(c.Request.Context())
		if err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiSuccess(c, gin.H{"choices": choices, "events": events})
		return
	}
	tasks, _, err := model.ListSystemTasks(model.SystemTaskFilter{Type: fingerprintTask}, 0, 40)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	runs := make([]model.SystemTaskResponse, 0, len(tasks))
	for _, task := range tasks {
		runs = append(runs, task.ToResponse())
	}
	common.ApiSuccess(c, gin.H{"choices": choices, "schedule": currentFingerprintPlan(), "runs": runs})
}

func readFingerprintPlan(c *gin.Context, schedule bool) (fingerprintPlan, bool) {
	var plan fingerprintPlan
	if c.ShouldBindJSON(&plan) == nil && plan.valid(schedule) {
		if schedule && plan.Hours == 0 {
			return plan, true
		}
		choices, err := fingerprintChoices()
		if err != nil {
			common.ApiError(c, err)
			return plan, false
		}
		available := map[fingerprintTarget]bool{}
		for _, v := range choices {
			available[v.fingerprintTarget] = true
		}
		for _, t := range plan.Targets {
			if !available[t] {
				common.ApiErrorMsg(c, "Model or channel unavailable")
				return plan, false
			}
		}
		return plan, true
	}
	common.ApiErrorMsg(c, "Invalid fingerprint settings")
	return plan, false
}

func ScheduleFingerprints(c *gin.Context) {
	plan, ok := readFingerprintPlan(c, true)
	if !ok {
		return
	}
	data, err := common.Marshal(plan)
	if err == nil {
		err = model.UpdateOption(fingerprintOption, string(data))
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, plan)
}

func RunFingerprints(c *gin.Context) {
	plan, ok := readFingerprintPlan(c, false)
	if !ok {
		return
	}
	task, created, err := service.EnqueueSystemTask(fingerprintTask, plan)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !created {
		common.ApiErrorMsg(c, "Fingerprint test already running")
		return
	}
	common.ApiSuccess(c, task.TaskID)
}

type fingerprintHandler struct{}

func (fingerprintHandler) Type() string  { return fingerprintTask }
func (fingerprintHandler) Enabled() bool { return currentFingerprintPlan().Hours > 0 }
func (fingerprintHandler) Interval() time.Duration {
	return time.Duration(currentFingerprintPlan().Hours) * time.Hour
}
func (fingerprintHandler) NewPayload() any { return currentFingerprintPlan() }

type fingerprintReport struct {
	fingerprintChoice
	Consistency string                 `json:"consistency,omitempty"`
	Decision    string                 `json:"decision"`
	Used        int                    `json:"used"`
	Numbers     int                    `json:"numbers"`
	Matches     []lmfpd.AnalysisResult `json:"matches"`
}
type fingerprintBatch struct {
	Bank      string              `json:"bank"`
	Completed int                 `json:"completed"`
	Reports   []fingerprintReport `json:"reports"`
}

func (fingerprintHandler) Run(ctx context.Context, task *model.SystemTask, runner string) {
	var batch fingerprintBatch
	status := model.SystemTaskStatusFailed
	var runErr error
	defer func() { finishSystemTaskHandler(task, runner, status, batch, runErr) }()
	var plan fingerprintPlan
	if task.DecodePayload(&plan) != nil || !plan.valid(plan.Hours != 0) || len(plan.Targets) == 0 {
		runErr = errors.New("Invalid fingerprint settings")
		return
	}
	choices, err := fingerprintChoices()
	if err != nil {
		runErr = err
		return
	}
	userID, err := resolveChannelTestUserID(nil)
	if err != nil {
		runErr = err
		return
	}
	download, cancel := context.WithTimeout(ctx, 90*time.Second)
	detector, err := lmfpd.Load(download, lmfpd.LoadOptions{})
	cancel()
	if err != nil {
		runErr = errors.New("Fingerprint library unavailable")
		return
	}
	batch.Bank = detector.BuiltAt()
	for _, target := range plan.Targets {
		if ctx.Err() != nil {
			runErr = ctx.Err()
			return
		}
		report := fingerprintReport{fingerprintChoice: fingerprintChoice{fingerprintTarget: target}, Decision: "unavailable"}
		i := slices.IndexFunc(choices, func(v fingerprintChoice) bool { return v.fingerprintTarget == target })
		if i >= 0 {
			report.fingerprintChoice = choices[i]
			report.Icon = ""
			report.Decision = "failed"
			report.sample(ctx, detector, userID, func() {
				batch.Completed++
				_ = model.UpdateSystemTaskState(task.TaskID, runner, batch)
			})
		}
		batch.Reports = append(batch.Reports, report)
		batch.Completed = len(batch.Reports) * 3
		if err = model.UpdateSystemTaskState(task.TaskID, runner, batch); err != nil {
			runErr = err
			return
		}
	}
	if slices.ContainsFunc(batch.Reports, func(r fingerprintReport) bool { return r.Used > 0 }) {
		status = model.SystemTaskStatusSucceeded
	} else {
		runErr = errors.New("No usable samples")
	}
}
