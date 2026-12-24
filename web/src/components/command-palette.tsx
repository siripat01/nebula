import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { Dialog } from "radix-ui";
import { type KeyboardEvent, type RefObject, useEffect, useId, useMemo, useState } from "react";
import { deploymentsQuery, projectsQuery } from "@/api/queries";
import { useSelectedProject } from "@/lib/project";
import { cn } from "@/lib/utils";

type Group = "Pages" | "Deployments" | "Projects";

interface Command {
  id: string;
  label: string;
  hint?: string;
  run(): void;
}

interface Section {
  group: Group;
  commands: Command[];
}

const PAGES = [
  { to: "/", label: "Overview" },
  { to: "/deployments", label: "Deployments" },
  { to: "/deployments/new", label: "New deployment" },
] as const;

const matches = (command: Command, query: string) => {
  const haystack = `${command.label} ${command.hint ?? ""}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
};

function useSections(close: () => void): Section[] {
  const navigate = useNavigate();
  const project = useSelectedProject();
  const projects = useQuery(projectsQuery());
  const deployments = useQuery({ ...deploymentsQuery(project ?? ""), enabled: Boolean(project) });

  return useMemo(() => {
    const go = (run: () => unknown) => () => {
      close();
      void run();
    };
    return [
      {
        group: "Pages",
        commands: PAGES.map(({ to, label }) => ({
          id: `page-${to}`,
          label,
          run: go(() => navigate({ to, search: (prev) => ({ project: prev.project }) })),
        })),
      },
      {
        group: "Deployments",
        commands: project
          ? (deployments.data?.items ?? []).map((d) => ({
              id: `deployment-${d.name}`,
              label: d.name,
              hint: d.model,
              run: go(() =>
                navigate({
                  to: "/deployments/$name",
                  params: { name: d.name },
                  search: { project, tab: "summary" },
                }),
              ),
            }))
          : [],
      },
      {
        group: "Projects",
        commands: (projects.data?.items ?? []).map((p) => ({
          id: `project-${p.name}`,
          label: `Switch to ${p.name}`,
          hint: p.name === project ? "Current" : undefined,
          run: go(() => navigate({ to: ".", search: (prev) => ({ ...prev, project: p.name }) })),
        })),
      },
    ];
  }, [close, navigate, project, deployments.data, projects.data]);
}

interface Row {
  command: Command;
  index: number;
}

interface CommandPaletteProps {
  onClose(): void;
  fallbackFocus: RefObject<HTMLElement | null>;
}

export function CommandPalette({ onClose, fallbackFocus }: CommandPaletteProps) {
  const sections = useSections(onClose);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const [openedFrom] = useState(() => document.activeElement);

  const { groups, count } = useMemo(() => {
    let index = 0;
    const found = sections
      .map(({ group, commands }) => ({
        group,
        rows: commands
          .filter((command) => matches(command, query))
          .map((command): Row => ({ command, index: index++ })),
      }))
      .filter(({ rows }) => rows.length > 0);
    return { groups: found, count: index };
  }, [sections, query]);
  const current = Math.min(active, count - 1);

  useEffect(() => {
    if (current < 0) return;
    const option = document.getElementById(`${listId}-${current}`);
    if (option) option.scrollIntoView({ block: "nearest" });
  }, [current, listId]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const last = count - 1;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActive(current >= last ? 0 : current + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        setActive(current <= 0 ? last : current - 1);
        break;
      case "Enter":
        event.preventDefault();
        groups.flatMap(({ rows }) => rows)[current]?.command.run();
        break;
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/40" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const opener =
              openedFrom instanceof HTMLElement &&
              openedFrom.isConnected &&
              openedFrom !== document.body
                ? openedFrom
                : fallbackFocus.current;
            opener?.focus();
          }}
          className="fixed top-[14vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-[560px] -translate-x-1/2 overflow-hidden rounded-xl border border-rule bg-surface shadow-[0_18px_48px_-18px_rgb(15_23_42/0.45)]"
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <div className="flex items-center gap-2 border-b border-rule px-3.5 py-3">
            <Search className="size-4 shrink-0 text-muted" aria-hidden />
            <input
              role="combobox"
              aria-label="Search pages, deployments and projects"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={current >= 0 ? `${listId}-${current}` : undefined}
              aria-autocomplete="list"
              autoComplete="off"
              spellCheck={false}
              placeholder="Jump to a page, deployment or project"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
            />
            <kbd className="rounded-[5px] border border-b-2 border-rule bg-canvas px-1.5 font-mono text-[11.5px] text-muted">
              Esc
            </kbd>
          </div>
          <div
            id={listId}
            role="listbox"
            aria-label="Results"
            className="max-h-[50vh] overflow-auto p-1.5"
          >
            {groups.map(({ group, rows }) => (
              // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot group the options of a listbox
              <div key={group} role="group" aria-label={group}>
                <div aria-hidden className="px-2 pt-1.5 pb-1 text-xs text-muted">
                  {group}
                </div>
                {rows.map(({ command, index }) => (
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the combobox input handles the keys
                  // biome-ignore lint/a11y/useFocusableInteractive: focus stays in the input, which names the active option
                  <div
                    key={command.id}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === current}
                    onClick={command.run}
                    onMouseMove={() => setActive(index)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-[7px] px-2 py-1.5 text-sm",
                      index === current && "bg-canvas",
                    )}
                  >
                    {command.label}
                    {command.hint && (
                      <span className="ml-auto text-[13px] text-muted">{command.hint}</span>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {count === 0 && (
            <p role="status" className="px-3.5 pb-4 text-sm text-muted">
              No match for "{query}".
            </p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
