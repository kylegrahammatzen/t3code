import { describe, expect, it } from "vite-plus/test";

import {
  groupInbox,
  type InboxSection,
  MACHINE_COLORS,
  needsAnswer,
  resolveMachineColors,
} from "./sidebarView.logic";

describe("resolveMachineColors", () => {
  it("gives every machine its own color, whatever order they arrive in", () => {
    const colors = resolveMachineColors(["b", "a"], {});
    expect(colors.get("a")).not.toBe(colors.get("b"));
    expect(resolveMachineColors(["a", "b"], {}).get("a")).toBe(colors.get("a"));
  });

  it("keeps a chosen color and does not give it to another machine", () => {
    const chosen = MACHINE_COLORS[0].value;
    const colors = resolveMachineColors(["a", "b"], { b: chosen });
    expect(colors.get("b")).toBe(chosen);
    expect(colors.get("a")).not.toBe(chosen);
  });
});

describe("needsAnswer", () => {
  const quiet = { hasPendingApprovals: false, hasPendingUserInput: false };
  it("counts approvals and questions, not quiet threads", () => {
    expect(needsAnswer(quiet)).toBe(false);
    expect(needsAnswer({ ...quiet, hasPendingApprovals: true })).toBe(true);
    expect(needsAnswer({ ...quiet, hasPendingUserInput: true })).toBe(true);
    expect(needsAnswer({ ...quiet, pendingSubagentRequest: "approval" })).toBe(true);
  });
});

describe("groupInbox", () => {
  it("puts each thread in its section and keeps a group whole at its most urgent one", () => {
    const thread = (id: string, section: InboxSection, group?: string) => ({
      id,
      section,
      ...(group ? { group: { id: group } } : {}),
    });
    const sections = groupInbox(
      [
        thread("a", "read"),
        thread("b", "done"),
        thread("c", "read", "g"),
        thread("d", "needs-you", "g"),
        thread("e", "needs-you"),
        thread("f", "running"),
      ],
      ({ section }) => section,
    );
    expect(sections.map(({ id, threads }) => [id, threads.map((entry) => entry.id)])).toEqual([
      ["needs-you", ["c", "d", "e"]],
      ["done", ["b"]],
      ["running", ["f"]],
      ["read", ["a"]],
    ]);
  });
});
