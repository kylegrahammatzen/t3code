import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import type { CommandOutputView } from "@t3tools/client-runtime/state/command-output";
import { commandDisplayText } from "@t3tools/client-runtime/work-log/command-label";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import type { EnvironmentId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts/orchestrationV2";
import { isPullRequestWatchTask } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import { T, useGT, useMessages } from "gt-react";
import { useState, type ComponentProps } from "react";

import { textDirection } from "~/textDirection";
import { useSideThreadTrigger } from "../../hooks/useSideThreadTrigger";
import { useChildThreadInputs, useQuietThreadShell } from "../../state/entities";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentQuery } from "../../state/query";
import { InlineButton } from "../ui/button";
import { CommandOutputPanel, useCommandOutputStreaming } from "./CommandOutputPanel";
import { ShellCommandBlock } from "./ShellCommandBlock";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import { useThreadNowDisclosure } from "./ThreadNow";
import { threadRelationshipStatusLabel } from "./ThreadRelationshipIcon";
import { SubagentTurnItemLink } from "./V2LifecycleRow";
import { WatchedPullRequests } from "./WatchedPullRequests";

interface BackgroundWorkCommonProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly task: OrchestrationV2PendingBackgroundTask;
  readonly turnItems: ThreadStructure["turnItems"];
  /** The task's text as its row shows it, so Details can skip what only repeats it. */
  readonly lineLabel: string;
}

export interface BackgroundWorkDetailsProps extends BackgroundWorkCommonProps {
  readonly onOpenThread: ComponentProps<typeof SubagentTurnItemLink>["onOpenThread"];
  /** Other tasks are listed too, so output starts shorter. */
  readonly compact: boolean;
}

/** The turn item that started the task and carries its time, command, and progress. */
export function backgroundWorkTurnItem(
  task: OrchestrationV2PendingBackgroundTask,
  turnItems: ThreadStructure["turnItems"],
) {
  const itemKey = task.nativeItemId ?? task.taskId;
  return turnItems.findLast((candidate) =>
    task.itemId === undefined
      ? candidate.id === itemKey ||
        candidate.nativeItemRef?.nativeId === itemKey ||
        (task.kind === "subagent" &&
          candidate.type === "subagent" &&
          candidate.subagentId === task.taskId)
      : candidate.id === task.itemId,
  );
}

function describeBackgroundTask(
  task: OrchestrationV2PendingBackgroundTask,
  turnItems: ThreadStructure["turnItems"],
  streamsOutput: boolean,
  lineLabel: string,
  gt: ReturnType<typeof useGT>,
) {
  const kindLabel = (kind: string) => {
    switch (kind) {
      case "subagent":
        return gt({ context: "kind of background work" })`subagent`;
      case "command":
        return gt({ context: "kind of background work" })`command`;
      case "monitor":
        return gt({ context: "kind of background work" })`monitor`;
      case "background_task":
        return gt({ context: "kind of background work" })`background task`;
      default:
        return kind.replaceAll("_", " ");
    }
  };
  const item = backgroundWorkTurnItem(task, turnItems);
  const command = task.command ?? (item?.type === "command_execution" ? item.input : undefined);
  const description = task.description?.trim();
  const describedApart = !!description && description !== command?.trim();
  const title = describedApart
    ? description
    : command
      ? gt({ context: "title of a background shell command" })`Command`
      : kindLabel(task.kind);
  const outputItemId =
    streamsOutput && item?.type === "command_execution" && item.status === "running"
      ? item.id
      : undefined;
  const agent = task.kind === "subagent" && item?.type === "subagent" ? item : undefined;
  const childThreadId =
    task.kind === "subagent" ? (task.childThreadId ?? agent?.childThreadId) : undefined;
  const addsToLine =
    isPullRequestWatchTask(task) ||
    (describedApart && task.kind !== "subagent" && description !== lineLabel) ||
    (!!command && command.trim() !== lineLabel) ||
    !!childThreadId ||
    !!agent;
  return { item, command, title, outputItemId, childThreadId, agent, addsToLine };
}

function PendingSubagentRow({
  environmentId,
  childThreadId,
  title,
  action,
  onOpenThread,
}: {
  environmentId: EnvironmentId;
  childThreadId: ThreadId | null | undefined;
  title: string;
  action: React.ReactNode;
  onOpenThread: ComponentProps<typeof SubagentTurnItemLink>["onOpenThread"];
}) {
  const m = useMessages();
  const trigger = useSideThreadTrigger();
  const child = useQuietThreadShell(
    childThreadId ? scopeThreadRef(environmentId, childThreadId) : null,
  )?.source;
  const status = child?.activityRunStatus ?? child?.status ?? null;
  const displayTitle = formatSubagentDisplayTitle(title);
  return (
    <ThreadDetailsControl
      part="backgroundAgent"
      {...(childThreadId
        ? trigger((intent) => {
            onOpenThread(childThreadId, undefined, intent);
          })
        : { render: <div /> })}
    >
      <span
        dir={textDirection(displayTitle)}
        className="min-w-0 flex-1 truncate text-left text-xs font-normal text-muted-foreground transition-colors group-hover/subagent:text-foreground"
      >
        {displayTitle}
      </span>
      {action ?? (
        <span className="shrink-0 text-xs font-normal text-muted-foreground/70">
          {threadRelationshipStatusLabel(status, m)}
        </span>
      )}
    </ThreadDetailsControl>
  );
}

export function BackgroundWorkDetailsTrigger(props: BackgroundWorkCommonProps) {
  const gt = useGT();
  const { open, setOpen, panelId } = useThreadNowDisclosure();
  const streamsOutput = useCommandOutputStreaming(props.environmentId);
  const described = describeBackgroundTask(
    props.task,
    props.turnItems,
    streamsOutput,
    props.lineLabel,
    gt,
  );
  const [outputSeenFor, setOutputSeenFor] = useState<TurnItemId | null>(null);
  // Only the output says whether a running command has printed anything, so watch it until the
  // first text arrives, then stop. A silent command sends nothing after the first frame.
  const probedItemId =
    !open && !described.addsToLine && described.outputItemId !== outputSeenFor
      ? described.outputItemId
      : undefined;
  const probe = useEnvironmentQuery<CommandOutputView, unknown>(
    probedItemId
      ? orchestrationEnvironment.v2.commandOutput({
          environmentId: props.environmentId,
          input: {
            threadId: props.task.sourceThreadId ?? described.item?.threadId ?? props.threadId,
            itemId: probedItemId,
          },
        })
      : null,
  );
  if (probedItemId && probe.data && probe.data.output.text.length > 0) {
    setOutputSeenFor(probedItemId);
  }
  const repeatsLine =
    !described.addsToLine && (!described.outputItemId || described.outputItemId !== outputSeenFor);
  return (
    <InlineButton
      tone="muted"
      aria-expanded={open}
      aria-controls={panelId}
      // Expanding details that only repeat the row is noise, unless the row is cut off or already open.
      className={!open && repeatsLine ? "hidden in-data-text-cut-off:inline-flex" : undefined}
      onClick={() => setOpen(!open)}
    >
      {open ? <T>Hide</T> : <T>Details</T>}
    </InlineButton>
  );
}

function BackgroundWorkDetailsContent(
  props: BackgroundWorkDetailsProps & { readonly panelId: string },
) {
  const gt = useGT();
  const streamsOutput = useCommandOutputStreaming(props.environmentId);
  const parentRef = scopeThreadRef(props.environmentId, props.threadId);
  const requests = useChildThreadInputs(parentRef);
  const { task } = props;
  const { item, command, title, outputItemId, childThreadId, agent } = describeBackgroundTask(
    task,
    props.turnItems,
    streamsOutput,
    props.lineLabel,
    gt,
  );
  const remote = agent?.remoteChild;
  const request =
    task.kind === "subagent"
      ? requests.find(
          (child) =>
            child.environmentId === (remote?.environmentId ?? props.environmentId) &&
            child.id === (remote?.threadId ?? childThreadId),
        )
      : undefined;
  const action = request ? (
    <span className="text-info-foreground group-hover/subagent:underline underline-offset-2">
      {request.hasPendingApprovals ? <T>Open approval</T> : <T>Open question</T>}
    </span>
  ) : null;
  return (
    <div
      id={props.panelId}
      role="region"
      aria-label={gt`Background work`}
      className="grid grid-rows-[1fr] opacity-100 transition-[grid-template-rows,opacity] duration-200 ease-out starting:grid-rows-[0fr] starting:opacity-0 motion-reduce:transition-none"
    >
      <div className="min-h-0 overflow-hidden">
        <div className="mb-1.5 max-h-96 space-y-1 overflow-y-auto px-1 text-xs">
          {isPullRequestWatchTask(task) ? (
            <WatchedPullRequests threadRef={parentRef} tasks={[task]} />
          ) : agent ? (
            <SubagentTurnItemLink
              parentRef={parentRef}
              item={agent}
              onOpenThread={props.onOpenThread}
              background={{ action, fallbackTitle: title, childThreadId }}
            />
          ) : task.kind === "subagent" ? (
            <PendingSubagentRow
              environmentId={props.environmentId}
              childThreadId={childThreadId}
              title={title}
              action={action}
              onOpenThread={props.onOpenThread}
            />
          ) : command || outputItemId ? (
            <ShellCommandBlock command={command && commandDisplayText(command)}>
              {outputItemId ? (
                <CommandOutputPanel
                  environmentId={props.environmentId}
                  threadId={task.sourceThreadId ?? item?.threadId ?? props.threadId}
                  itemId={outputItemId}
                  resizable={props.compact ? "compact" : "full"}
                />
              ) : null}
            </ShellCommandBlock>
          ) : (
            <p className="text-muted-foreground wrap-anywhere">{title}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export function BackgroundWorkDetailsPanel(props: BackgroundWorkDetailsProps) {
  const { open, panelId } = useThreadNowDisclosure();
  if (!open) return null;
  return <BackgroundWorkDetailsContent {...props} panelId={panelId} />;
}
