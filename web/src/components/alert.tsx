import { CircleAlert, Info, type LucideIcon, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type AlertTone = "info" | "warn" | "bad";

const tones: Record<AlertTone, { icon: LucideIcon; frame: string; role: "alert" | "status" }> = {
  info: { icon: Info, frame: "border-l-focus bg-surface [&_svg]:text-focus", role: "status" },
  warn: {
    icon: TriangleAlert,
    frame: "border-l-warn bg-surface [&_svg]:text-warn",
    role: "status",
  },
  bad: { icon: CircleAlert, frame: "border-l-bad bg-bad-bg [&_svg]:text-bad", role: "alert" },
};

interface AlertProps {
  tone: AlertTone;
  title: string;
  headingLevel?: 2 | 3;
  children?: ReactNode;
  action?: ReactNode;
}

export function Alert({ tone, title, headingLevel = 2, children, action }: AlertProps) {
  const { icon: Icon, frame, role } = tones[tone];
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div
      role={role}
      className={cn(
        "grid grid-cols-[auto_1fr_auto] items-start gap-x-2.5 gap-y-0.5 rounded-md border border-l-[3px] border-rule px-3.5 py-2.5",
        frame,
      )}
    >
      <Icon className="mt-0.5 size-4" aria-hidden />
      <Heading className="font-semibold">{title}</Heading>
      {children && (
        <div className={cn("col-start-2 text-sm", tone === "bad" ? "text-ink" : "text-muted")}>
          {children}
        </div>
      )}
      {action && <div className="col-start-3 row-span-2 row-start-1 self-center">{action}</div>}
    </div>
  );
}
