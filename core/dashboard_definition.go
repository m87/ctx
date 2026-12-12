package core

import (
	"bytes"
	"encoding/json"
	"fmt"
	"slices"
)

const (
	dashboardColumnCount   = 16
	dashboardMaxWidgets    = 200
	dashboardMaxTextLength = 20000
)

type dashboardDefinition struct {
	Version int               `json:"version"`
	Query   string            `json:"query"`
	Period  string            `json:"period,omitempty"`
	Widgets []dashboardWidget `json:"widgets"`
}

type dashboardWidget struct {
	ID         string                 `json:"id"`
	Type       string                 `json:"type"`
	Layout     dashboardWidgetLayout  `json:"layout"`
	Query      string                 `json:"query"`
	Properties map[string]interface{} `json:"properties"`
}

type dashboardWidgetLayout struct {
	X      int `json:"x"`
	Y      int `json:"y"`
	Width  int `json:"width"`
	Height int `json:"height"`
}

func validateDashboardDefinition(raw json.RawMessage, validateQuery func(string) error) error {
	if len(raw) == 0 {
		return nil
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	var value interface{}
	if err := decoder.Decode(&value); err != nil {
		return invalidDefinition("dashboard definition must be valid JSON")
	}
	root, ok := value.(map[string]interface{})
	if !ok {
		return invalidDefinition("dashboard definition must be an object")
	}
	if len(root) == 0 {
		return nil
	}
	if _, ok := root["query"].(string); !ok {
		return invalidDefinition("dashboard query must be a string")
	}
	version, ok := root["version"].(json.Number)
	if !ok || version.String() != "1" {
		return invalidDefinition("unsupported dashboard definition version")
	}
	var definition dashboardDefinition
	if err := json.Unmarshal(raw, &definition); err != nil {
		return invalidDefinition("dashboard definition is invalid")
	}
	if definition.Period != "" && !slices.Contains(dashboardPeriods, definition.Period) {
		return invalidDefinition("invalid dashboard period")
	}
	if err := validateQuery(definition.Query); err != nil {
		return invalidDefinition("dashboard query: " + err.Error())
	}
	if _, ok := root["widgets"].([]interface{}); !ok {
		return invalidDefinition("dashboard widgets must be an array")
	}
	if len(definition.Widgets) > dashboardMaxWidgets {
		return invalidDefinition("dashboard cannot contain more than 200 widgets")
	}
	ids := make(map[string]struct{}, len(definition.Widgets))
	for i, widget := range definition.Widgets {
		if widget.ID == "" {
			return invalidDefinition("widget ID is required")
		}
		if _, exists := ids[widget.ID]; exists {
			return invalidDefinition("widget IDs must be unique")
		}
		ids[widget.ID] = struct{}{}
		if !slices.Contains([]string{"text", "kpi", "gauge", "radar", "bar", "heatmap", "line", "table"}, widget.Type) {
			return invalidDefinition(fmt.Sprintf("unknown widget type %q", widget.Type))
		}
		widgetValue, ok := rootWidgetAt(root, i)
		if !ok {
			return invalidDefinition("dashboard widget is invalid")
		}
		if _, ok := widgetValue["query"].(string); !ok {
			return invalidDefinition("widget query must be a string")
		}
		if _, ok := widgetValue["properties"].(map[string]interface{}); !ok {
			return invalidDefinition("widget properties must be an object")
		}
		minimumWidth, minimumHeight := 2, 2
		if widget.Type == "kpi" {
			minimumWidth = 3
		}
		if widget.Type == "gauge" {
			minimumWidth, minimumHeight = 4, 4
		}
		if widget.Type == "radar" {
			minimumWidth, minimumHeight = 5, 5
		}
		if widget.Type == "bar" || widget.Type == "line" {
			minimumWidth, minimumHeight = 5, 4
		}
		if widget.Type == "heatmap" {
			minimumWidth, minimumHeight = 6, 4
		}
		if widget.Type == "table" {
			minimumWidth, minimumHeight = 6, 4
		}
		layout := widget.Layout
		if layout.X < 0 || layout.X+layout.Width > dashboardColumnCount || layout.Y < 0 || layout.Width < minimumWidth || layout.Height < minimumHeight {
			return invalidDefinition("widget layout is outside the grid or below its minimum size")
		}
		if err := validateQuery(widget.Query); err != nil {
			return invalidDefinition(fmt.Sprintf("widget %q query: %s", widget.ID, err))
		}
		if widget.Type == "text" {
			text, ok := widget.Properties["text"].(string)
			if !ok {
				return invalidDefinition("text widget properties.text must be a string")
			}
			if len(text) > dashboardMaxTextLength {
				return invalidDefinition("text widget text exceeds 20000 characters")
			}
			if err := validateTextWidgetPresentation(widget.Properties); err != nil {
				return err
			}
		} else if err := validateDashboardMetric(widget); err != nil {
			return err
		}
		for j := 0; j < i; j++ {
			if dashboardLayoutsOverlap(layout, definition.Widgets[j].Layout) {
				return invalidDefinition("widgets cannot overlap")
			}
		}
	}
	return nil
}

func validateTextWidgetPresentation(properties map[string]interface{}) error {
	for key, options := range map[string][]string{
		"horizontalAlign": {"left", "center", "right"},
		"verticalAlign":   {"top", "center", "bottom"},
	} {
		if raw, exists := properties[key]; exists {
			value, ok := raw.(string)
			valid := false
			for _, option := range options {
				if ok && value == option {
					valid = true
				}
			}
			if !valid {
				return invalidDefinition("text widget " + key + " is invalid")
			}
		}
	}
	if raw, exists := properties["fontSize"]; exists {
		size, ok := raw.(float64)
		if !ok || size < 8 || size > 96 || size != float64(int(size)) {
			return invalidDefinition("text widget fontSize must be a whole number between 8 and 96 pixels")
		}
	}
	return nil
}

func rootWidgetAt(root map[string]interface{}, index int) (map[string]interface{}, bool) {
	widgets, ok := root["widgets"].([]interface{})
	if !ok || index >= len(widgets) {
		return nil, false
	}
	widget, ok := widgets[index].(map[string]interface{})
	return widget, ok
}

func dashboardLayoutsOverlap(a, b dashboardWidgetLayout) bool {
	return a.X < b.X+b.Width && a.X+a.Width > b.X && a.Y < b.Y+b.Height && a.Y+a.Height > b.Y
}

func invalidDefinition(description string) error {
	return &InvalidDashboardError{Description: description}
}
