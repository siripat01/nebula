import { type ReactNode, useId } from "react";
import type { Deployment } from "@/api/gen/types.gen";
import { CloudBadge } from "@/components/cloud-badge";
import { formatUsd } from "@/lib/format";
import { ttftStatus } from "@/lib/registries";

function Panel({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-lg border border-rule bg-surface px-5 py-4">
      <h2 id={id} className="font-display text-base font-semibold">
        {title}
      </h2>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">{children}</dl>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="tnum min-w-0 break-words">{children}</dd>
    </>
  );
}

export function SummaryTab({ deployment: d }: { deployment: Deployment }) {
  const ttft = ttftStatus(d);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel title="Model">
        <Row label="Model">{d.model}</Row>
        <Row label="Runtime">{d.runtime}</Row>
        <Row label="Tier">{d.tier}</Row>
        <Row label="Endpoint">
          <code className="rounded-sm bg-canvas px-1.5 py-0.5 text-[13px]">{d.endpoint}</code>
          <span className="mt-1 block text-[13px] text-muted">OpenAI-compatible base URL</span>
        </Row>
      </Panel>
      <Panel title="Placement and cost">
        <Row label="Cluster">{d.cluster}</Row>
        <Row label="Cloud">
          <CloudBadge cloud={d.cloud} />
        </Row>
        <Row label="Pool">{d.pool}</Row>
        <Row label="Cost">{formatUsd(d.usdPerHour, { perHour: true })}</Row>
      </Panel>
      <Panel title="Scaling">
        <Row label="Ready">
          {d.replicas.ready} {d.replicas.ready === 1 ? "replica" : "replicas"}
        </Row>
        <Row label="Range">
          {d.replicas.min} to {d.replicas.max}
        </Row>
      </Panel>
      <Panel title="Right now">
        <Row label="Requests">{d.metrics.requestsPerSecond} req/s</Row>
        <Row label="Time to first token, p95">
          {ttft.state === "idle" ? (
            "No traffic"
          ) : (
            <span className={ttft.state === "over" ? "font-medium text-warn" : undefined}>
              {ttft.ms} ms
              <span className="text-muted"> against a target of {ttft.target} ms</span>
            </span>
          )}
        </Row>
        <Row label="Throughput">{d.metrics.tokensPerSecond} tokens/s</Row>
      </Panel>
    </div>
  );
}
