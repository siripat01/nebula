// Command nebula-controller turns ModelDeployments into running model servers.
package main

import (
	"flag"
	"log/slog"
	"os"
	"time"

	"github.com/go-logr/logr"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/healthz"
	metricsserver "sigs.k8s.io/controller-runtime/pkg/metrics/server"

	"github.com/siripat01/nebula/internal/controller"
)

var version = "development"

func main() {
	profileName := flag.String("profile", "fake", "the runtime profile for every deployment")
	image := flag.String("model-image", "", "the model server image the profile runs")
	clusterName := flag.String("cluster-name", "kind-local", "the Cluster this controller runs in and sends heartbeats for")
	leaderElect := flag.Bool("leader-elect", false, "reconcile only while holding the Lease, so two replicas never both write")
	probeAddr := flag.String("health-addr", ":8081", "listen address of /healthz and /readyz")
	flag.Parse()

	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(log)
	ctrl.SetLogger(logr.FromSlogHandler(log.Handler()))
	log.Info("starting", "version", version, "profile", *profileName, "image", *image)

	if err := run(*profileName, *image, *clusterName, *leaderElect, *probeAddr); err != nil {
		log.Error("controller", "err", err)
		os.Exit(1)
	}
	log.Info("stopped")
}

func run(profileName, image, clusterName string, leaderElect bool, probeAddr string) error {
	profile, err := controller.NewProfile(profileName, image)
	if err != nil {
		return err
	}
	cfg, err := ctrl.GetConfig()
	if err != nil {
		return err
	}
	mgr, err := ctrl.NewManager(cfg, ctrl.Options{
		Scheme: controller.NewScheme(),
		Cache:  controller.CacheOptions(),
		// Off until Lesson 11.
		Metrics:                metricsserver.Options{BindAddress: "0"},
		HealthProbeBindAddress: probeAddr,
		LeaderElection:         leaderElect,
		LeaderElectionID:       "nebula-controller",
		// Give the Lease up on shutdown, so the next pod starts at once. Safe
		// because the process exits as soon as Start returns.
		LeaderElectionReleaseOnCancel: true,
	})
	if err != nil {
		return err
	}
	if err := mgr.AddHealthzCheck("ping", healthz.Ping); err != nil {
		return err
	}
	if err := mgr.AddReadyzCheck("ping", healthz.Ping); err != nil {
		return err
	}

	r := &controller.ModelDeploymentReconciler{Client: mgr.GetClient(), Profile: profile}
	if err := r.SetupWithManager(mgr); err != nil {
		return err
	}
	c := &controller.ClusterReconciler{Client: mgr.GetClient(), Name: clusterName, Now: time.Now}
	if err := c.SetupWithManager(mgr); err != nil {
		return err
	}
	return mgr.Start(ctrl.SetupSignalHandler())
}
