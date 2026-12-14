import type { Cloud } from "@/api/gen/types.gen";
import { clouds } from "@/lib/registries";

interface CloudBadgeProps {
  cloud: Cloud;
  region?: string;
}

/** Cloud identity: a colored dot plus the text, so color is never the only signal. */
export function CloudBadge({ cloud, region }: CloudBadgeProps) {
  const { label, colorVar } = clouds[cloud];
  return (
    <span className="inline-flex items-center gap-1.5">
      <i className="size-2 rounded-full" style={{ backgroundColor: colorVar }} aria-hidden />
      {region ? `${label} ${region}` : label}
    </span>
  );
}
