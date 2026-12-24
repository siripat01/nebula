// Command fake-llm serves an OpenAI-compatible chat stream with a fixed reply,
// so Nebula runs end to end without a model or a GPU.
package main

import (
	"context"
	"errors"
	"flag"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/siripat01/nebula/internal/fakellm"
)

func main() {
	addr := flag.String("addr", ":8000", "listen address (vLLM's default port)")
	reply := flag.String("reply", "This is fake-llm. It streams a fixed reply so Nebula runs without a GPU.", "the text of every answer")
	ttft := flag.Duration("ttft", 300*time.Millisecond, "wait before the first token")
	tps := flag.Float64("tokens-per-second", 20, "speed after the first token; 0 for no wait")
	model := flag.String("model", "fake", "model name when the request names none")
	flag.Parse()

	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	log.Info("starting", "addr", *addr, "ttft", *ttft, "tokensPerSecond", *tps)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	srv := &http.Server{
		Addr: *addr,
		Handler: fakellm.NewHandler(fakellm.Config{
			Reply:           *reply,
			TTFT:            *ttft,
			TokensPerSecond: *tps,
			Model:           *model,
		}),
		// No WriteTimeout: a stream may run longer than any fixed limit.
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("listen", "err", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Error("shutdown", "err", err)
		os.Exit(1)
	}
	log.Info("stopped")
}
