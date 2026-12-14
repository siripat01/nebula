import { describe, expect, it } from "vitest";
import { deploymentColumns } from "./deployments-table";
import { SORT_KEYS } from "./search";

describe("deployment columns", () => {
  it("are exactly the columns the URL's sort parameter can name", () => {
    expect(deploymentColumns(1).map((column) => column.id)).toEqual([...SORT_KEYS]);
  });
});
