package model

import (
	"fmt"
	"math"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
)

var modelTypes = []string{"", "chat", "embedding", "rerank", "image", "audio", "video", "decision"}
var modelModalities = []string{"text", "image", "audio", "video", "file", "embedding", "decision"}

func (m *Model) ValidateCapabilities() error {
	if m.ContextLength < 0 || m.ContextLength > math.MaxInt32 {
		return fmt.Errorf("context length must be between 0 and %d tokens", math.MaxInt32)
	}
	if !slices.Contains(modelTypes, m.ModelType) {
		return fmt.Errorf("invalid model type: %s", m.ModelType)
	}
	for direction, values := range [][]string{m.InputModalities, m.OutputModalities} {
		for _, modality := range values {
			if !slices.Contains(modelModalities, modality) || (direction == 0 && (modality == "embedding" || modality == "decision")) {
				return fmt.Errorf("invalid model modality: %s", modality)
			}
		}
	}
	return nil
}

// Explicit metadata wins over conservative inference for existing non-chat models.
// An unspecified modality list remains unrestricted until an administrator sets it.
func (m *Model) EffectiveCapabilities(name string) (kind string, input, output []string) {
	if m != nil {
		kind, input, output = m.ModelType, m.InputModalities, m.OutputModalities
	}
	if kind == "" {
		normalized := strings.ToLower(name)
		switch {
		case common.IsJevDecisionModel(normalized):
			kind = "decision"
		case strings.Contains(normalized, "embed"):
			kind = "embedding"
		case strings.Contains(normalized, "rerank"):
			kind = "rerank"
		case common.IsImageGenerationModel(name):
			kind = "image"
		}
	}
	if kind == "decision" && len(output) == 0 {
		output = []string{"decision"}
	}
	return
}

func ModelCapabilities(name string) (string, []string, []string) {
	return modelEndpointMetadataForName(name).EffectiveCapabilities(name)
}

type PlaygroundModelOption struct {
	ID               string                  `json:"id"`
	Icon             string                  `json:"icon,omitempty"`
	ModelType        string                  `json:"model_type,omitempty"`
	InputModalities  []string                `json:"input_modalities,omitempty"`
	OutputModalities []string                `json:"output_modalities,omitempty"`
	Endpoints        []constant.EndpointType `json:"supported_endpoint_types"`
}

// PlaygroundModelOptions enriches the caller's authorized model IDs with the
// same effective capabilities and model/vendor artwork used in the catalog.
func PlaygroundModelOptions(names []string) []PlaygroundModelOption {
	options := make([]PlaygroundModelOption, 0, len(names))
	if len(names) == 0 {
		return options
	}
	vendorIcons := make(map[int]string)
	for _, vendor := range GetVendors() {
		vendorIcons[vendor.ID] = vendor.Icon
	}
	for _, name := range names {
		metadata := modelEndpointMetadataForName(name)
		option := PlaygroundModelOption{ID: name, Endpoints: GetModelSupportEndpointTypes(name)}
		option.ModelType, option.InputModalities, option.OutputModalities = metadata.EffectiveCapabilities(name)
		if metadata != nil {
			option.Icon = metadata.Icon
			if option.Icon == "" {
				option.Icon = vendorIcons[metadata.VendorID]
			}
		}
		options = append(options, option)
	}
	return options
}

func ModelContextLength(name string) int {
	if metadata := modelEndpointMetadataForName(name); metadata != nil {
		return metadata.ContextLength
	}
	return 0
}
