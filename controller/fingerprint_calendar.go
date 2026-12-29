package controller

import (
	"context"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"gorm.io/gorm"
)

type fingerprintObservation struct {
	fingerprintTarget
	ID          int64    `json:"id"`
	Channel     string   `json:"channel"`
	Time        int64    `json:"time"`
	Verdict     string   `json:"verdict"`
	Prediction  string   `json:"prediction,omitempty"`
	Probability *float64 `json:"probability,omitempty"`
	Decision    string   `json:"decision"`
	Scheduled   bool     `json:"scheduled"`
}

// Fetch compact observations across the whole calendar, independently of the
// recent-run limit. The extra day lets the browser use its own midnight.
func fingerprintCalendar(ctx context.Context) ([]fingerprintObservation, error) {
	events := make([]fingerprintObservation, 0)
	var tasks []model.SystemTask
	err := model.DB.WithContext(ctx).Select("id", "created_at", "payload", "result", "status").
		Where("type = ? AND created_at >= ? AND status IN ?", fingerprintTask, time.Now().Add(-31*24*time.Hour).Unix(), []model.SystemTaskStatus{model.SystemTaskStatusSucceeded, model.SystemTaskStatusFailed}).
		FindInBatches(&tasks, 100, func(_ *gorm.DB, _ int) error {
			for _, task := range tasks {
				var plan fingerprintPlan
				if task.DecodePayload(&plan) != nil {
					continue
				}
				var batch fingerprintBatch
				if task.Result != "" && common.UnmarshalJsonStr(task.Result, &batch) != nil {
					continue
				}
				for _, target := range plan.Targets {
					event := fingerprintObservation{fingerprintTarget: target, ID: task.ID, Time: task.CreatedAt, Verdict: "unknown", Decision: "failed", Scheduled: plan.Hours > 0}
					for _, r := range batch.Reports {
						if r.fingerprintTarget != target {
							continue
						}
						event.Channel = r.Channel
						event.Decision = r.Decision
						if r.Decision == "scored" && r.Used == 3 && len(r.Matches) > 0 {
							event.Probability = r.Matches[0].Probability
							if r.Consistency != "" {
								event.Verdict = r.Consistency
							}
						}
						if len(r.Matches) > 0 {
							event.Prediction = r.Matches[0].DisplayName
							if event.Prediction == "" {
								event.Prediction = r.Matches[0].Model
							}
						}
						break
					}
					events = append(events, event)
				}
			}
			return nil
		}).Error
	return events, err
}
