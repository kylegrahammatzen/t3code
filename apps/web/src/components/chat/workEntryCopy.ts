import {
  turnItemNeedsDetailFetch,
  turnItemOutputText,
} from "@t3tools/client-runtime/work-log/item-detail";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import type { MessageResolver } from "~/i18n/messages";
import type { TimelineWorkEntry } from "./timelineRowContext";

/** Reads an entry's stored item; null when it is gone, throws when it cannot be read. */
export type WorkEntryItemReader = (
  entry: TimelineWorkEntry,
) => Promise<OrchestrationV2TurnItem | null>;

export type WorkEntryCopyPart = "input" | "output" | "both";

export type WorkEntryCopyKind = "command" | "edit" | "thought" | "other";

export interface WorkEntryCopyResult {
  readonly text: string;
  /** Entries whose output could not be read, so the copy is short of what was asked for. */
  readonly missing: number;
}

const FETCHES_AT_ONCE = 4;

export function workEntryCopyKind(entry: TimelineWorkEntry): WorkEntryCopyKind {
  const type = entry.projectedItem?.item.type;
  if (type === "command_execution" || (type === undefined && entry.command)) return "command";
  if (type === "file_change") return "edit";
  return type === "reasoning" || entry.itemType === "reasoning" ? "thought" : "other";
}

function inputText(entry: TimelineWorkEntry, label: string): string {
  const item = entry.projectedItem?.item;
  if (item?.type === "command_execution") return item.input.trim() || label;
  if (item?.type === "file_change") {
    return item.changes?.length
      ? [...new Set(item.changes.map((change) => change.path))].join("\n")
      : item.fileName;
  }
  return (item === undefined && (entry.rawCommand ?? entry.command)?.trim()) || label;
}

/** Whether the entry can have more to copy than its input; some only find out once it is read. */
export function workEntryMayHaveOutput(entry: TimelineWorkEntry): boolean {
  const item = entry.projectedItem?.item;
  if (workEntryCopyKind(entry) === "thought") return false;
  if (item === undefined) return Boolean(entry.detail?.trim());
  return (
    item.type === "file_change" ||
    turnItemNeedsDetailFetch(item) ||
    turnItemOutputText(item) !== null
  );
}

async function readItem(entry: TimelineWorkEntry, read: WorkEntryItemReader) {
  const item = entry.projectedItem?.item;
  // The timeline never carries an edit's diff, and says nothing about leaving it out.
  if (!item || (item.type !== "file_change" && !turnItemNeedsDetailFetch(item))) {
    return { item, missing: false };
  }
  const fetched = await read(entry).catch(() => null);
  return fetched?.type === item.type ? { item: fetched, missing: false } : { item, missing: true };
}

async function outputText(
  entry: TimelineWorkEntry,
  item: OrchestrationV2TurnItem | undefined,
  workspaceRoot: string | undefined,
  resolve: MessageResolver,
): Promise<string> {
  if (item === undefined) return entry.detail?.trim() ?? "";
  if (item.type !== "file_change") return turnItemOutputText(item)?.trimEnd() ?? "";
  // A failed edit keeps the provider's error where its diff would be.
  if (item.status === "failed") return item.diffStr?.trimEnd() ?? "";
  const { toolCallDiff } = await import("../../lib/toolCallDiff");
  const diff = toolCallDiff(item, workspaceRoot, resolve);
  return (
    diff.patch?.trim() ? diff.patch : diff.content.map((part) => part.text).join("\n")
  ).trimEnd();
}

export async function workEntryCopyText(input: {
  readonly entry: TimelineWorkEntry;
  readonly label: string;
  readonly part: WorkEntryCopyPart;
  readonly read: WorkEntryItemReader;
  readonly workspaceRoot: string | undefined;
  readonly resolve: MessageResolver;
}): Promise<WorkEntryCopyResult> {
  const { entry, label, part } = input;
  if (workEntryCopyKind(entry) === "thought") {
    const { item, missing } = await readItem(entry, input.read);
    const text = item?.type === "reasoning" ? item.text : entry.detail;
    return { text: text?.trim() || label, missing: missing ? 1 : 0 };
  }
  const shown = inputText(entry, label);
  if (part === "input") return { text: shown, missing: 0 };
  const { item, missing } = await readItem(entry, input.read);
  const output = await outputText(entry, item, input.workspaceRoot, input.resolve);
  return {
    text:
      part === "output"
        ? output
        : [shown, output === shown ? "" : output].filter(Boolean).join("\n\n"),
    missing: missing ? 1 : 0,
  };
}

/** The steps a group copy covers: what the agent did, without its thoughts. */
export const workEntryCopySteps = (entries: ReadonlyArray<TimelineWorkEntry>) =>
  entries.filter((entry) => workEntryCopyKind(entry) !== "thought");

export async function workGroupCopyText(input: {
  readonly entries: ReadonlyArray<TimelineWorkEntry>;
  readonly label: (entry: TimelineWorkEntry) => string;
  readonly withOutput: boolean;
  readonly read: WorkEntryItemReader;
  readonly workspaceRoot: string | undefined;
  readonly resolve: MessageResolver;
}): Promise<WorkEntryCopyResult> {
  const steps = workEntryCopySteps(input.entries);
  const heading = (entry: TimelineWorkEntry) =>
    workEntryCopyKind(entry) === "command"
      ? `$ ${inputText(entry, input.label(entry))}`
      : input.label(entry);
  if (!input.withOutput) return { text: steps.map(heading).join("\n"), missing: 0 };

  const blocks: string[] = [];
  let missing = 0;
  let next = 0;
  const work = async () => {
    while (next < steps.length) {
      const index = next++;
      const entry = steps[index]!;
      const result = await workEntryCopyText({
        ...input,
        entry,
        label: input.label(entry),
        part: "output",
      });
      missing += result.missing;
      blocks[index] = [heading(entry), result.text].filter(Boolean).join("\n");
    }
  };
  await Promise.all(Array.from({ length: FETCHES_AT_ONCE }, work));
  return { text: blocks.join("\n\n"), missing };
}
