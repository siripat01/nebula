import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { listProjectsOptions } from "@/api/gen/@tanstack/react-query.gen";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProject } from "@/lib/project";

export function ProjectSwitcher() {
  const project = useProject();
  const navigate = useNavigate();
  const projects = useQuery(listProjectsOptions());
  const names = projects.data?.items.map((p) => p.name) ?? [];

  return (
    <div className="mt-auto border-t border-on-ink-hover px-2.5 pt-3 text-[13px]">
      <span id="project-label" className="block text-on-ink-dim">
        Project
      </span>
      <Select
        value={project && names.includes(project) ? project : ""}
        disabled={names.length === 0}
        onValueChange={(next) =>
          navigate({ to: ".", search: (prev) => ({ ...prev, project: next }) })
        }
      >
        <SelectTrigger
          aria-labelledby="project-label"
          className="mt-1 h-8 w-full border-on-ink-hover bg-transparent px-2 text-on-ink shadow-none hover:bg-on-ink-hover data-[placeholder]:text-on-ink-dim"
        >
          <SelectValue placeholder={projects.isError ? "Unavailable" : "Loading"} />
        </SelectTrigger>
        <SelectContent>
          {names.map((name) => (
            <SelectItem key={name} value={name}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
