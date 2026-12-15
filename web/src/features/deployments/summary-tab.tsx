import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Deployment, Metric } from "@/api/gen/types.gen";
import { metricQuery } from "@/api/queries";
import { CloudBadge } from "@/components/cloud-badge";
import { CodeBlock } from "@/components/code-block";
import { Panel } from "@/components/panel";
import { StatTile } from "@/components/stat-tile";
import { formatUsd } from "@/lib/format";
import { useProject } from "@/lib/project";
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

function shellQuote(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}

export function endpointExamples({ endpoint, model }: Deployment) {
  const body = JSON.stringify({ model, messages: [{ role: "user", content: "Hello" }] });
  return [
    {
      id: "curl",
      label: "curl",
      code: `curl ${endpoint}/chat/completions \\
  -H "Authorization: Bearer $NEBULA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d ${shellQuote(body)}`,
    },
    {
      id: "python",
      label: "Python",
      code: `import os
from openai import OpenAI

client = OpenAI(base_url="${endpoint}", api_key=os.environ["NEBULA_API_KEY"])
reply = client.chat.completions.create(
    model=${JSON.stringify(model)},
    messages=[{"role": "user", "content": "Hello"}],
)
print(reply.choices[0].message.content)`,
    },
  ];
}

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

function useSeries(deployment: Deployment, metric: Metric): readonly number[] | undefined {
  const project = useProject();
  const { data } = useQuery(metricQuery(project, deployment.name, metric));
  return data?.points.map(([, value]) => value);
}

function RightNow({ deployment: d }: { deployment: Deployment }) {
  const ttft = ttftStatus(d);
  const requests = useSeries(d, "requests_per_second");
  const ttftSeries = useSeries(d, "ttft_p95_ms");
  const tokens = useSeries(d, "tokens_per_second");
  return (
    <div className="md:col-span-2">
      <Panel title="Right now">
        <div className="grid gap-3 md:grid-cols-3">
          <StatTile
            label="Requests per second"
            value={
              <>
                {oneDecimal.format(d.metrics.requestsPerSecond)} <small>req/s</small>
              </>
            }
            series={requests}
          />
          <StatTile
            label="Time to first token, p95"
            value={
              ttft.state === "idle" ? (
                "No traffic"
              ) : (
                <>
                  {ttft.ms} <small>ms</small>
                </>
              )
            }
            series={ttftSeries}
            tone={ttft.state === "over" ? "warn" : "default"}
            target={
              ttft.state === "idle"
                ? undefined
                : { value: ttft.target, current: ttft.ms, label: `Target ${ttft.target} ms` }
            }
          />
          <StatTile
            label="Throughput"
            value={
              <>
                {oneDecimal.format(d.metrics.tokensPerSecond)} <small>tokens/s</small>
              </>
            }
            series={tokens}
          />
        </div>
      </Panel>
    </div>
  );
}

export function SummaryTab({ deployment: d }: { deployment: Deployment }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Facts title="Model">
        <Row label="Model">{d.model}</Row>
        <Row label="Runtime">{d.runtime}</Row>
        <Row label="Tier">{d.tier}</Row>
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
      <Panel title="Use this endpoint" meta="OpenAI-compatible">
        <CodeBlock label="Endpoint examples" tabs={endpointExamples(d)} />
      </Panel>
      <RightNow deployment={d} />
    </div>
  );
}
