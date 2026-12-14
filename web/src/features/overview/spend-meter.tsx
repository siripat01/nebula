import { LazyMotion, MotionConfig, m } from "motion/react";
import { useEffect, useRef } from "react";
import type { SpendCategory, SpendSummary } from "@/api/gen/types.gen";
import { formatUsd } from "@/lib/format";

const loadFeatures = () => import("@/lib/motion-features").then((mod) => mod.default);

/** Draw order and label for each category; the type makes a new contract category fail typecheck. */
const categories: Record<SpendCategory, { label: string; swatch: string; order: number }> = {
  training: { label: "Training", swatch: "bg-s1", order: 0 },
  inference: { label: "Inference", swatch: "bg-s2", order: 1 },
  workspaces: { label: "Workspaces", swatch: "bg-s3", order: 2 },
  idle: {
    label: "Idle GPUs",
    swatch: "bg-rule outline outline-1 -outline-offset-1 outline-s3",
    order: 3,
  },
};

/** A number that slides in when its text changes. The first render does not animate. */
function Ticker({ text }: { text: string }) {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  return (
    <m.span
      key={text}
      className="inline-block"
      initial={mounted.current ? { opacity: 0.3, y: -8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
    >
      {text}
    </m.span>
  );
}

function Forecast({ spend }: { spend: SpendSummary }) {
  const over = spend.monthForecastUsd > spend.monthBudgetUsd;
  return (
    <p className="mt-2.5 text-[13px] text-muted">
      <b className="font-semibold text-ink">{formatUsd(spend.todayUsd)}</b> today ·{" "}
      <b className="font-semibold text-ink">{formatUsd(spend.monthToDateUsd)}</b> of{" "}
      {formatUsd(spend.monthBudgetUsd)} this month,{" "}
      {over ? (
        <span className="font-medium text-warn">
          on track to finish at {formatUsd(spend.monthForecastUsd)}, over budget
        </span>
      ) : (
        <>on track to finish at {formatUsd(spend.monthForecastUsd)}</>
      )}
    </p>
  );
}

export function SpendMeter({ spend }: { spend: SpendSummary }) {
  const rows = [...spend.byCategory].sort(
    (a, b) => categories[a.category].order - categories[b.category].order,
  );
  const total = rows.reduce((sum, row) => sum + row.usdPerHour, 0);

  return (
    <LazyMotion features={loadFeatures}>
      <MotionConfig reducedMotion="user">
        <section
          aria-label="Spend"
          className="tnum grid grid-cols-[auto_1fr] items-center gap-x-7 gap-y-1.5 rounded-lg border border-rule bg-surface px-5 py-[18px]"
        >
          <div className="font-display text-[44px] leading-none font-semibold tracking-[-0.01em]">
            <Ticker text={formatUsd(spend.usdPerHour)} />
            <small className="mt-1.5 block font-sans text-[13px] font-normal tracking-normal text-muted">
              per hour right now
            </small>
          </div>
          <div>
            <div className="flex h-2.5 overflow-hidden rounded-[5px] bg-rule" aria-hidden>
              {total > 0 &&
                rows.map(({ category, usdPerHour }) => (
                  <i
                    key={category}
                    className={categories[category].swatch}
                    style={{ width: `${(usdPerHour / total) * 100}%` }}
                  />
                ))}
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-[18px] gap-y-1.5 text-[13px] text-muted">
              {rows.map(({ category, usdPerHour }) => (
                <li key={category}>
                  <i
                    className={`mr-1.5 inline-block size-[9px] rounded-[2px] align-[-1px] ${categories[category].swatch}`}
                    aria-hidden
                  />
                  {categories[category].label} {formatUsd(usdPerHour, { perHour: true })}
                </li>
              ))}
            </ul>
            <Forecast spend={spend} />
          </div>
        </section>
      </MotionConfig>
    </LazyMotion>
  );
}
