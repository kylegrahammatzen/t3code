import { describe, expect, it } from "vite-plus/test";

import { resolveThreadDetailsOrder } from "./threadDetailsItems";
import { groupThreadDetailsBlocks, moveThreadDetailsRow } from "./threadDetailsSections";

const DEFAULT_ORDER = resolveThreadDetailsOrder({ threadDetailsOrder: [] });
const ids = (order: Parameters<typeof groupThreadDetailsBlocks>[0]) =>
  groupThreadDetailsBlocks(order).map((section) => section.id);

describe("groupThreadDetailsBlocks", () => {
  it("joins environment and usage rows, even when the saved order separates them", () => {
    const sections = groupThreadDetailsBlocks([
      "context",
      "environment",
      "servers",
      "usage",
      "git",
    ]);
    expect(sections.map(({ title, blocks }) => [title, blocks])).toEqual([
      ["Usage", ["context", "usage"]],
      ["Environment", ["environment", "git"]],
      [null, ["servers"]],
    ]);
  });
});

describe("moveThreadDetailsRow", () => {
  it("moves one row inside its section", () => {
    const order = moveThreadDetailsRow(DEFAULT_ORDER, "machineLoad", "usage");
    expect(order.slice(-3)).toEqual(["context", "machineLoad", "usage"]);
    expect(ids(order)).toEqual(ids(DEFAULT_ORDER));
  });

  it("takes the whole section along when a row is dropped on another one", () => {
    const order = moveThreadDetailsRow(DEFAULT_ORDER, "context", "openIn");
    expect(ids(order).slice(0, 2)).toEqual(["section-usage", "section-environment"]);
    expect(order.slice(0, 3)).toEqual(["context", "usage", "machineLoad"]);
  });

  it("saves the default order as empty", () => {
    const order = moveThreadDetailsRow(DEFAULT_ORDER, "context", "environment");
    expect(moveThreadDetailsRow(order, "context", "tasks")).toEqual([]);
  });
});
