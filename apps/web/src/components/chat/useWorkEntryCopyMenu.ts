import { turnItemDetailRevision } from "@t3tools/client-runtime/work-log/item-detail";
import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import { msg, useGT, useMessages } from "gt-react";
import { use, type MouseEvent } from "react";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { writeTextToClipboard } from "../../hooks/useCopyToClipboard";
import { readLocalApi } from "../../localApi";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { toastManager } from "../ui/toast";
import { workEntryDisplayLabel } from "./MessagesTimeline.logic";
import { TimelineRowCtx, type TimelineWorkEntry } from "./timelineRowContext";
import {
  workEntryCopyKind,
  workEntryCopySteps,
  workEntryCopyText,
  workEntryMayHaveOutput,
  workGroupCopyText,
  type WorkEntryCopyResult,
  type WorkEntryItemReader,
} from "./workEntryCopy";

type CopyAction = "input" | "output" | "both" | "steps" | "steps-output";

/**
 * Right-click menu that asks how much of a tool row, or of its whole group, to copy. Rows cannot be
 * selected as text, so the browser's own Copy never works on them.
 */
export function useWorkEntryCopyMenu() {
  const { activeThreadEnvironmentId, turnItemSource, workspaceRoot } = use(TimelineRowCtx);
  const gt = useGT();
  const m = useMessages();
  const fetchItem = useAtomQueryRunner(
    (input: Parameters<typeof orchestrationEnvironment.turnItem>[0]["input"]) =>
      turnItemSource && input.revision !== undefined
        ? turnItemSource.detail({ ...input, revision: input.revision })
        : orchestrationEnvironment.turnItem({ environmentId: activeThreadEnvironmentId, input }),
    { label: "copy tool output", reportFailure: false },
  );
  const read: WorkEntryItemReader = async (entry) => {
    const projected = entry.projectedItem;
    if (!projected) return null;
    const result = await fetchItem(
      {
        threadId: projected.sourceThreadId,
        itemId: projected.sourceItemId,
        revision: turnItemDetailRevision(projected.item),
      },
      { signal: AbortSignal.timeout(10_000) },
    );
    return result._tag === "Success" ? result.value.item : null;
  };
  const label = (entry: TimelineWorkEntry) => workEntryDisplayLabel(entry, workspaceRoot, m);

  const copy = async (build: () => Promise<WorkEntryCopyResult>) => {
    try {
      const { text, missing } = await build();
      if (!text) {
        toastManager.add(
          missing > 0
            ? { type: "error", title: gt`Couldn't load the output` }
            : { type: "info", title: gt`There is no output to copy` },
        );
        return;
      }
      await writeTextToClipboard(text, {
        target: "tool call",
        unavailableMessage: msg("Clipboard API is unavailable while copying."),
        failureMessage: msg("Failed to copy to the clipboard."),
      });
      toastManager.add(
        missing > 0
          ? { type: "warning", title: gt`Copied, but some output couldn't be loaded` }
          : { type: "success", title: gt`Copied` },
      );
    } catch (error) {
      toastManager.add({
        type: "error",
        title: gt`Failed to copy`,
        description: error instanceof Error ? error.message : gt`An error occurred.`,
      });
    }
  };

  return (
    event: MouseEvent<HTMLElement>,
    entry: TimelineWorkEntry | null,
    group: ReadonlyArray<TimelineWorkEntry> | undefined,
  ) => {
    const api = readLocalApi();
    if (!api || event.defaultPrevented) return;
    const selection = event.currentTarget.ownerDocument.defaultView?.getSelection();
    // An opened row's label is selectable; selected text keeps the regular Copy.
    if (selection && !selection.isCollapsed && selection.containsNode(event.target as Node, true)) {
      return;
    }
    const steps = workEntryCopySteps(group ?? []);
    const items: ContextMenuItem<CopyAction>[] = [];
    if (entry) {
      const kind = workEntryCopyKind(entry);
      items.push({
        id: "input",
        label:
          kind === "command"
            ? gt`Copy command`
            : kind === "edit"
              ? gt`Copy file path`
              : kind === "thought"
                ? gt`Copy thought`
                : gt`Copy text`,
      });
      if (workEntryMayHaveOutput(entry)) {
        items.push(
          { id: "output", label: kind === "edit" ? gt`Copy changes` : gt`Copy output` },
          {
            id: "both",
            label:
              kind === "command"
                ? gt`Copy command and output`
                : kind === "edit"
                  ? gt`Copy path and changes`
                  : gt`Copy text and output`,
          },
        );
      }
    }
    if (steps.length > 1 || (!entry && steps.length > 0)) {
      const count = steps.length;
      items.push(
        {
          id: "steps",
          label: gt`Copy list of all steps (${{ count }})`,
          separatorBefore: items.length > 0,
        },
        { id: "steps-output", label: gt`Copy all steps with output` },
      );
    }
    if (items.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    void api.contextMenu
      .show(items, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event))
      .then((action) => {
        if (action === null) return;
        const shared = { read, workspaceRoot, resolve: m };
        if (action === "steps" || action === "steps-output") {
          return copy(() =>
            workGroupCopyText({
              ...shared,
              entries: steps,
              label,
              withOutput: action === "steps-output",
            }),
          );
        }
        if (entry) {
          return copy(() =>
            workEntryCopyText({ ...shared, entry, label: label(entry), part: action }),
          );
        }
      });
  };
}
