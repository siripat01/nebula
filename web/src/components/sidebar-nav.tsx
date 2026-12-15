import { Link } from "@tanstack/react-router";
import { CommandPaletteTrigger } from "@/components/command-palette-trigger";
import { ProjectSwitcher } from "@/components/project-switcher";
import { useSelectedProject } from "@/lib/project";
import { useNavCounts } from "@/lib/use-nav-counts";
import { cn } from "@/lib/utils";

const ROW = "flex items-center justify-between rounded-sm px-2.5 py-2 text-sm";

function Count({ value }: { value: number | undefined }) {
  if (value === undefined) return null;
  return <em className="tnum text-xs not-italic">{value}</em>;
}

function NavLink({
  to,
  exact,
  count,
  children,
}: {
  to: "/" | "/deployments";
  exact?: boolean;
  count?: number;
  children: string;
}) {
  return (
    <Link
      to={to}
      search={(prev) => ({ project: prev.project })}
      activeOptions={{ exact }}
      className={cn(
        ROW,
        "text-on-ink-dim no-underline hover:text-on-ink",
        "outline-offset-0 focus-visible:outline-on-ink data-[status=active]:bg-on-ink-hover data-[status=active]:text-on-ink",
      )}
    >
      {children}
      <Count value={count} />
    </Link>
  );
}

function InfoRow({ label, count }: { label: string; count: number | undefined }) {
  return (
    <li className={cn(ROW, "text-on-ink-faint")}>
      {label}
      <Count value={count} />
    </li>
  );
}

export function SidebarNav() {
  const counts = useNavCounts(useSelectedProject());
  return (
    <aside className="flex flex-col md:sticky md:top-0 md:h-screen bg-ink px-3.5 py-5 text-on-ink-soft">
      <div className="mx-2.5 mb-6 font-display text-lg font-bold text-on-ink">nebula</div>
      <div className="mb-3">
        <CommandPaletteTrigger />
      </div>
      <nav aria-label="Main">
        <ul className="flex flex-col gap-0.5">
          <li>
            <NavLink to="/" exact>
              Overview
            </NavLink>
          </li>
          <li>
            <NavLink to="/deployments" count={counts.deployments}>
              Deployments
            </NavLink>
          </li>
        </ul>
      </nav>
      <ul aria-label="Also running" className="mt-4 flex flex-col gap-0.5">
        <InfoRow label="Training" count={counts.training} />
        <InfoRow label="Workspaces" count={counts.workspaces} />
      </ul>
      <ProjectSwitcher />
    </aside>
  );
}
