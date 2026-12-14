import type { Workload } from "@/api/gen/types.gen";

/** Workloads that hold GPUs now: a scaled-to-zero deployment or a finished run is not "running". */
export const isLive = (w: Workload) => w.gpus.count > 0 && w.status.phase !== "Succeeded";

export const gpuSummary = (w: Pick<Workload, "gpus">) =>
  `${w.gpus.count} × ${w.gpus.type}${w.gpus.capacity === "spot" ? " spot" : ""}`;
