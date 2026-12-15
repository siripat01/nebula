import type { ReactNode } from "react";
import type { Deployment } from "@/api/gen/types.gen";
import { CloudBadge } from "@/components/cloud-badge";
import { Panel } from "@/components/panel";
import { formatUsd } from "@/lib/format";
import { ttftStatus } from "@/lib/registries";

function Facts({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel title={title}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">{children}</dl>
    </Panel>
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
      <Facts title="Model">
        <Row label="Model">{d.model}</Row>
        <Row label="Runtime">{d.runtime}</Row>
        <Row label="Tier">{d.tier}</Row>
        <Row label="Endpoint">
          <code className="rounded-sm bg-canvas px-1.5 py-0.5 text-[13px]">{d.endpoint}</code>
          <span className="mt-1 block text-[13px] text-muted">OpenAI-compatible base URL</span>
        </Row>
      </Facts>
      <Facts title="Placement and cost">
        <Row label="Cluster">{d.cluster}</Row>
        <Row label="Cloud">
          <CloudBadge cloud={d.cloud} />
        </Row>
        <Row label="Pool">{d.pool}</Row>
        <Row label="Cost">{formatUsd(d.usdPerHour, { perHour: true })}</Row>
      </Facts>
      <Facts title="Scaling">
        <Row label="Ready">
          {d.replicas.ready} {d.replicas.ready === 1 ? "replica" : "replicas"}
        </Row>
        <Row label="Range">
          {d.replicas.min} to {d.replicas.max}
        </Row>
      </Facts>
      <Facts title="Right now">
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
      </Facts>
    </div>
  );
}
