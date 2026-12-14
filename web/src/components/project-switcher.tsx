import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { listProjectsOptions } from "@/api/gen/@tanstack/react-query.gen";
import { useProject } from "@/lib/project";

/** A native select: the platform's own keyboard and screen reader behavior, and no popover code to ship. */
export function ProjectSwitcher() {
  const project = useProject();
  const navigate = useNavigate();
  const projects = useQuery(listProjectsOptions());
  const names = projects.data?.items.map((p) => p.name) ?? [];

  return (
    <div className="mt-auto border-t border-on-ink-hover px-2.5 pt-3 text-[13px]">
      <label htmlFor="project-select" className="block text-on-ink-dim">
        Project
      </label>
      <div className="relative mt-1">
        <select
          id="project-select"
          value={project && names.includes(project) ? project : ""}
          disabled={names.length === 0}
          onChange={(event) =>
            navigate({ to: ".", search: (prev) => ({ ...prev, project: event.target.value }) })
          }
          className="h-8 w-full appearance-none rounded-md border border-on-ink-hover bg-transparent pr-7 pl-2 text-on-ink hover:bg-on-ink-hover disabled:text-on-ink-dim [&>option]:bg-surface [&>option]:text-ink"
        >
          {names.length === 0 && (
            <option value="">{projects.isError ? "Unavailable" : "Loading"}</option>
          )}
          {names.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-on-ink-dim"
          aria-hidden
        />
      </div>
    </div>
  );
}
