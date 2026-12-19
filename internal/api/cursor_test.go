package api

import (
	"cmp"
	"encoding/base64"
	"errors"
	"net/url"
	"slices"
	"strings"
	"testing"
)

// The handlers define their own sort keys in later steps. These two stand in:
// a name, and the workloads key (price descending, then name).
type nameKey struct {
	Name string `json:"n"`
}

type priceKey struct {
	USD  float64 `json:"u"`
	Name string  `json:"n"`
}

func byName(a, b nameKey) int { return cmp.Compare(a.Name, b.Name) }

func byPriceDesc(a, b priceKey) int {
	if c := cmp.Compare(b.USD, a.USD); c != 0 {
		return c
	}
	return cmp.Compare(a.Name, b.Name)
}

func nameOf(s string) nameKey { return nameKey{Name: s} }

func names(ss ...string) []string { return ss }

func TestCursorRoundTrip(t *testing.T) {
	t.Run("name key", func(t *testing.T) {
		want := nameKey{Name: "charlie"}
		got, err := decodeCursor[nameKey](encodeCursor(want))
		if err != nil {
			t.Fatalf("decode: %v", err)
		}
		if got != want {
			t.Errorf("got %+v, want %+v", got, want)
		}
	})
	t.Run("price key", func(t *testing.T) {
		want := priceKey{USD: 0.8, Name: "support-bot"}
		got, err := decodeCursor[priceKey](encodeCursor(want))
		if err != nil {
			t.Fatalf("decode: %v", err)
		}
		if got != want {
			t.Errorf("got %+v, want %+v", got, want)
		}
	})
}

// A cursor travels in a query string, so it must need no escaping there.
func TestCursorIsURLSafe(t *testing.T) {
	// These names give '+', '/' and '=' in standard base64.
	for _, name := range []string{"charlie", "a>?", "~~~~", "xy"} {
		c := encodeCursor(nameKey{Name: name})
		if strings.ContainsAny(c, "+/=") {
			t.Errorf("cursor for %q = %q, has one of + / =", name, c)
		}
		if url.QueryEscape(c) != c {
			t.Errorf("cursor for %q = %q, changes when put in a URL", name, c)
		}
	}
}

func TestDecodeCursorRejectsGarbage(t *testing.T) {
	tests := []struct {
		name   string
		cursor string
	}{
		{"empty", ""},
		{"not base64", "!!!"},
		{"base64 but not JSON", "aGVsbG8"}, // "hello"
		{"JSON of the wrong shape", encodeRaw(`{"n":5}`)},
		{"JSON array", encodeRaw(`["charlie"]`)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := decodeCursor[nameKey](tt.cursor)
			if !errors.Is(err, errBadCursor) {
				t.Errorf("err = %v, want errBadCursor", err)
			}
		})
	}
}

func TestPageLimit(t *testing.T) {
	ptr := func(n int) *int { return &n }
	tests := []struct {
		name    string
		limit   *int
		want    int
		wantErr bool
	}{
		{"absent means the default", nil, 100, false},
		{"smallest", ptr(1), 1, false},
		{"largest", ptr(500), 500, false},
		{"zero", ptr(0), 0, true},
		{"negative", ptr(-1), 0, true},
		{"too large", ptr(501), 0, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := pageLimit(tt.limit)
			if tt.wantErr {
				if err == nil {
					t.Errorf("pageLimit = %d, want an error", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("err = %v", err)
			}
			if got != tt.want {
				t.Errorf("pageLimit = %d, want %d", got, tt.want)
			}
		})
	}
}

func TestPaginateTwoPages(t *testing.T) {
	items := names("alpha", "bravo", "charlie", "delta", "echo", "foxtrot")

	page1, next := mustPage(t, items, 3, nil)
	assertNames(t, "page 1", page1, "alpha", "bravo", "charlie")
	if next == nil {
		t.Fatal("page 1: nextCursor is nil, want a cursor")
	}

	page2, next := mustPage(t, items, 3, next)
	assertNames(t, "page 2", page2, "delta", "echo", "foxtrot")
	if next != nil {
		t.Errorf("page 2: nextCursor = %q, want nil on the last page", *next)
	}
}

func TestPaginateInsertBetweenPages(t *testing.T) {
	items := names("alpha", "bravo", "charlie", "delta", "echo", "foxtrot")
	_, next := mustPage(t, items, 3, nil)

	// One insert lands before the boundary, one after it.
	items = names("aaa-new", "alpha", "bravo", "charlie", "cobra", "delta", "echo", "foxtrot")
	page2, _ := mustPage(t, items, 3, next)
	assertNames(t, "page 2", page2, "cobra", "delta", "echo")
}

func TestPaginateBoundaryDeleted(t *testing.T) {
	items := names("alpha", "bravo", "charlie", "delta", "echo", "foxtrot")
	_, next := mustPage(t, items, 3, nil)

	items = names("alpha", "bravo", "delta", "echo", "foxtrot") // charlie deleted
	page2, _ := mustPage(t, items, 3, next)
	assertNames(t, "page 2", page2, "delta", "echo", "foxtrot")
}

func TestPaginateExactFit(t *testing.T) {
	page, next := mustPage(t, names("alpha", "bravo", "charlie"), 3, nil)
	assertNames(t, "page", page, "alpha", "bravo", "charlie")
	if next != nil {
		t.Errorf("nextCursor = %q, want nil: nothing comes after charlie", *next)
	}
}

// An empty page must encode as [] in JSON, not null, so it must not be a nil slice.
func TestPaginateEmpty(t *testing.T) {
	t.Run("no items", func(t *testing.T) {
		page, next := mustPage(t, nil, 3, nil)
		if page == nil || len(page) != 0 {
			t.Errorf("page = %#v, want an empty, non-nil slice", page)
		}
		if next != nil {
			t.Errorf("nextCursor = %q, want nil", *next)
		}
	})
	t.Run("cursor past the end", func(t *testing.T) {
		past := encodeCursor(nameOf("zulu"))
		page, next := mustPage(t, names("alpha", "bravo"), 3, &past)
		if page == nil || len(page) != 0 {
			t.Errorf("page = %#v, want an empty, non-nil slice", page)
		}
		if next != nil {
			t.Errorf("nextCursor = %q, want nil", *next)
		}
	})
}

func TestPaginateBadCursor(t *testing.T) {
	bad := "hello"
	_, _, err := paginate(names("alpha"), 3, &bad, nameOf, byName)
	if !errors.Is(err, errBadCursor) {
		t.Errorf("err = %v, want errBadCursor", err)
	}
}

// Walking every page one item at a time must return each item exactly once,
// in order, even where two items share a price.
func TestPaginateTieOnPrice(t *testing.T) {
	type workload struct {
		name string
		usd  float64
	}
	items := []workload{
		{"eval-sweep", 0.8},
		{"support-bot", 0.8},
		{"nok-notebook", 0.71},
		{"idle-a", 0},
		{"idle-b", 0},
	}
	key := func(w workload) priceKey { return priceKey{USD: w.usd, Name: w.name} }
	if !slices.IsSortedFunc(items, func(a, b workload) int { return byPriceDesc(key(a), key(b)) }) {
		t.Fatal("test data is not sorted by price descending, then name")
	}

	var got []string
	var cursor *string
	for range len(items) + 1 {
		page, next, err := paginate(items, 1, cursor, key, byPriceDesc)
		if err != nil {
			t.Fatalf("paginate: %v", err)
		}
		for _, w := range page {
			got = append(got, w.name)
		}
		if next == nil {
			break
		}
		cursor = next
	}
	want := []string{"eval-sweep", "support-bot", "nok-notebook", "idle-a", "idle-b"}
	if !slices.Equal(got, want) {
		t.Errorf("walked %v, want %v", got, want)
	}
}

// mustPage pages a sorted list of names.
func mustPage(t *testing.T, items []string, limit int, cursor *string) ([]string, *string) {
	t.Helper()
	page, next, err := paginate(items, limit, cursor, nameOf, byName)
	if err != nil {
		t.Fatalf("paginate: %v", err)
	}
	return page, next
}

func assertNames(t *testing.T, label string, got []string, want ...string) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Errorf("%s = %v, want %v", label, got, want)
	}
}

// encodeRaw makes a cursor from any JSON text, valid key or not.
func encodeRaw(json string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(json))
}
