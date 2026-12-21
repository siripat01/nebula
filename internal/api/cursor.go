package api

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
)

const (
	defaultLimit = 100
	maxLimit     = 500
)

var errBadCursor = errors.New("bad cursor")

func encodeCursor[K any](key K) string {
	b, err := json.Marshal(key)
	if err != nil {
		panic(fmt.Sprintf("encode cursor: %v", err))
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

func decodeCursor[K any](s string) (K, error) {
	var k K

	bytes, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return k, fmt.Errorf("%w: %w", errBadCursor, err)
	}

	if err = json.Unmarshal(bytes, &k); err != nil {
		return k, fmt.Errorf("%w: %w", errBadCursor, err)
	}

	return k, nil
}

func pageLimit(limit *int) (int, error) {
	if limit == nil {
		return defaultLimit, nil
	}
	if *limit < 1 || *limit > maxLimit {
		return 0, errors.New("invalid page limit")
	}
	return *limit, nil
}

func paginate[T, K any](items []T, limit int, cursor *string, key func(T) K, compare func(a, b K) int) ([]T, *string, error) {
	// 1. Find where the page starts.
	start := 0
	if cursor != nil {
		after, err := decodeCursor[K](*cursor)
		if err != nil {
			return nil, nil, err
		}
		// Skip everything the client has seen: keys <= the cursor's key.
		// "start < len(items)" stops us from running off the end.
		for start < len(items) && compare(key(items[start]), after) <= 0 {
			start++
		}
	}

	// 2. Cut the page: at most limit items from start.
	rest := items[start:]      // everything not yet seen (may be empty)
	n := min(limit, len(rest)) // never more than what is left
	page := make([]T, 0, n)    // non-nil, so JSON gives [] not null
	page = append(page, rest[:n]...)

	// 3. Is there a next page? Only if items remain after this one.
	if len(rest) <= limit {
		return page, nil, nil
	}
	next := encodeCursor(key(page[len(page)-1])) // key of the LAST item shown
	return page, &next, nil
}
