import type { Workload } from "@/api/gen/types.gen";

export const gpuSummary = (w: Pick<Workload, "gpus">) =>
  `${w.gpus.count} × ${w.gpus.type}${w.gpus.capacity === "spot" ? " spot" : ""}`;
