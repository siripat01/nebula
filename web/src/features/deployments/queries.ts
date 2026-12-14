import { getDeploymentOptions, listDeploymentsOptions } from "@/api/gen/@tanstack/react-query.gen";

/** The list asks for the contract's largest page, so filtering and sorting see every row in M1. */
export const LIST_LIMIT = 500;

/** Query factories live apart from the pages so a route loader can use them without pulling a page into the entry chunk. */
export const deploymentsQuery = (project: string) =>
  listDeploymentsOptions({ path: { project }, query: { limit: LIST_LIMIT } });

export const deploymentQuery = (project: string, name: string) =>
  getDeploymentOptions({ path: { project, name } });
