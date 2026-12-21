// Command nebula-api serves the Nebula API.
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

	"github.com/siripat01/nebula/internal/api"
	nebulav1alpha1 "github.com/siripat01/nebula/pkg/apis/nebula/v1alpha1"
	corev1 "k8s.io/api/core/v1"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/cache"
	"sigs.k8s.io/controller-runtime/pkg/client"
	metricsserver "sigs.k8s.io/controller-runtime/pkg/metrics/server"
)

var version = "development"

func main() {
	addr := flag.String("addr", ":8080", "listen address")
	flag.Parse()

	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(log)
	log.Info("starting", "version", version, "addr", *addr)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// In the pod this is the ServiceAccount token; on a laptop, ~/.kube/config.
	cfg, err := ctrl.GetConfig()
	if err != nil {
		log.Error("kubeconfig", "err", err)
		os.Exit(1)
	}
	// A manager with no controllers: here it only owns the cache.
	mgr, err := ctrl.NewManager(cfg, ctrl.Options{
		Scheme: api.NewScheme(),
		// The metrics server defaults to :8080, the API's own port. Off until Lesson 11.
		Metrics: metricsserver.Options{BindAddress: "0"},
		// The API serves its own /healthz and /readyz.
		HealthProbeBindAddress: "0",
	})
	if err != nil {
		log.Error("manager", "err", err)
		os.Exit(1)
	}

	s := api.NewServer(mgr.GetCache())

	// TODO 4: start the manager. mgr.Start(ctx) blocks until ctx is done, so
	// it needs its own goroutine (like ListenAndServe below). If it returns an
	// error, log it and exit 1.
	go func() {
		if err := mgr.Start(ctx); err != nil {
			log.Error("maneger", "err", err)
			os.Exit(1)
		}
	}()

	// TODO 5: in another goroutine: if warmCache(ctx, mgr.GetCache()) is true,
	// log "cache synced" and call s.MarkReady().

	go func() {
		if warmCache(ctx, mgr.GetCache()) {
			log.Info("cache synced")
			s.MarkReady()
		}
	}()

	srv := &http.Server{
		Addr:              *addr,
		Handler:           api.NewHandler(s),
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("listen", "err", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	log.Info("shutting down")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Error("shutdown", "err", err)
		os.Exit(1)
	}
	log.Info("stopped")
}

// warmCache starts an informer for every type the API reads, then waits until
// all of them have synced. It returns false if ctx ends first.
//
// The cache starts an informer the first time a type is read. Without this,
// WaitForCacheSync would have nothing to wait for and say "synced" at once,
// and the first request would pay for the initial List.
func warmCache(ctx context.Context, c cache.Cache) bool {
	for _, obj := range []client.Object{
		&corev1.Namespace{},
		&nebulav1alpha1.Cluster{},
		&nebulav1alpha1.ModelDeployment{},
	} {
		// TODO 6: c.GetInformer(ctx, obj) starts the informer for obj's type.
		// It returns (informer, error); we only need the error. On error,
		// return false.

		if _, err := c.GetInformer(ctx, obj); err != nil {
			return false
		}
	}
	// TODO 7: wait for all of them. Which method on c returns a bool?

	return c.WaitForCacheSync(ctx)
}
