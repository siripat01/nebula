package controller

import "testing"

func TestNewProfile(t *testing.T) {
	p, err := NewProfile("fake", "kind.local/fake-llm:abc")
	if err != nil {
		t.Fatal(err)
	}
	if p.Image != "kind.local/fake-llm:abc" || p.Port != 8000 || p.ReadyPath != "/health" {
		t.Errorf("fake profile = %+v", p)
	}
	if p.Resources.Limits.Memory().IsZero() {
		t.Error("fake profile has no memory limit")
	}
}

func TestNewProfileRejects(t *testing.T) {
	tests := []struct{ name, profile, image string }{
		{"unknown profile", "gpu", "some/image"},
		{"no image", "fake", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if _, err := NewProfile(tt.profile, tt.image); err == nil {
				t.Errorf("NewProfile(%q, %q) = nil error, want one", tt.profile, tt.image)
			}
		})
	}
}
