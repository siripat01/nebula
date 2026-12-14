import type { Deployment } from "./gen";
import { notFound } from "./problem";
import type { ProjectState, Store } from "./store";

export function requireProject(store: Store, name: string): ProjectState {
  const state = store.projects.get(name);
  if (!state) throw notFound(`Project '${name}' does not exist.`);
  return state;
}

export function requireDeployment(
  store: Store,
  project: string,
  name: string,
): { state: ProjectState; deployment: Deployment } {
  const state = requireProject(store, project);
  const deployment = state.deployments.find((d) => d.name === name);
  if (!deployment) {
    throw notFound(`Deployment '${name}' does not exist in project '${project}'.`);
  }
  return { state, deployment };
}
