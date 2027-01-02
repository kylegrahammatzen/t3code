import {
  presentPendingBackgroundWork,
  type PendingBackgroundWorkItem,
} from "@t3tools/client-runtime/state/thread-execution";
import { commandDisplayText } from "@t3tools/client-runtime/work-log/command-label";
import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { T, useGT, useMessages, Var } from "gt-react";
import { useId, useState } from "react";

import { cn } from "~/lib/utils";
import { TopStatusIcon } from "../sidebar/SidebarThreadRow";
import { InlineButton } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { AgentElapsed } from "./AgentElapsed";
import {
  BackgroundWorkDetailsPanel,
  BackgroundWorkDetailsTrigger,
  backgroundWorkTurnItem,
  type BackgroundWorkDetailsProps,
} from "./BackgroundWorkDetails";
import { ThreadNowDisclosureContext, useTextCutOffRef } from "./ThreadNow";

type SubagentTurnItem = Extract<
  BackgroundWorkDetailsProps["turnItems"][number],
  { type: "subagent" }
>;

export interface BackgroundWorkListProps extends Pick<
  BackgroundWorkDetailsProps,
  "environmentId" | "threadId" | "turnItems" | "onOpenThread"
> {
  readonly tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>;
  /** Work only the user can finish, which gets its own heading and color. */
  readonly forUser: boolean;
  /** Stop ends every task of the thread, so only one list offers it. */
  readonly showStop: boolean;
  readonly stopDisabled: boolean;
  readonly stopping: boolean;
  readonly onStop: () => Promise<void>;
  readonly onStopSubagent: (item: SubagentTurnItem) => Promise<void>;
}

const INITIAL_ROW_COUNT = 6;

/** Background work at the end of the timeline, listed like the thread's agents: a row per task. */
export function BackgroundWorkList(props: BackgroundWorkListProps) {
  const gt = useGT();
  const m = useMessages();
  const [open, setOpen] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const items = presentPendingBackgroundWork(props.tasks, m)?.items ?? [];
  const visible = showAll ? items : items.slice(0, INITIAL_ROW_COUNT);
  const hiddenCount = items.length - visible.length;
  const label = props.forUser
    ? gt`Waiting on you`
    : gt({ context: "status of background work" })`Running`;
  const stopsFromHeading = props.showStop && items.length > 1;
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="mx-auto w-full max-w-(--chat-content-max-width) mb-2"
      data-background-work={props.forUser ? "user" : "running"}
    >
      {props.forUser ? (
        // Apart from the rows: a timer inside an alert is announced every second.
        <span role="alert" className="sr-only">
          {label}: {items.map((item) => item.label).join(", ")}
        </span>
      ) : null}
      {/* The header pads more than the rows; pull it back so their edges line up. */}
      <div className="relative -mx-1">
        <CollapsibleTrigger
          render={
            <CollapsibleSectionHeader
              dense
              expanded={open}
              tone={props.forUser ? "warning" : "muted"}
              accessory={<span className="shrink-0 font-normal tabular-nums">{items.length}</span>}
            />
          }
        >
          {label}
        </CollapsibleTrigger>
        {stopsFromHeading ? (
          // Over the header, which is itself a button, in line with the rows' actions.
          <span className="absolute end-21 top-1/2 flex -translate-y-1/2 text-xs">
            <StopButton
              all
              disabled={props.stopDisabled}
              stopping={props.stopping}
              onStop={props.onStop}
            />
          </span>
        ) : null}
      </div>
      <CollapsiblePanel>
        <ul aria-label={label} className="m-0 list-none p-0">
          {visible.map((item) => {
            const task = props.tasks.find((candidate) => candidate.taskId === item.taskId);
            return task ? (
              <BackgroundWorkRow
                key={item.taskId}
                {...props}
                task={task}
                presented={item}
                showStop={props.showStop && items.length === 1}
                compact={items.length > 1}
              />
            ) : null;
          })}
        </ul>
        {hiddenCount > 0 ? (
          <div className="flex h-8 items-center px-1 text-sm">
            <InlineButton tone="muted" onClick={() => setShowAll(true)}>
              <T>
                Show <Var>{hiddenCount}</Var> more
              </T>
            </InlineButton>
          </div>
        ) : null}
      </CollapsiblePanel>
    </Collapsible>
  );
}

function StopButton(props: {
  readonly all?: boolean;
  readonly name?: string;
  readonly disabled: boolean;
  readonly stopping: boolean;
  readonly onStop: () => Promise<void>;
}) {
  const gt = useGT();
  return (
    <InlineButton
      tone="muted"
      disabled={props.disabled || props.stopping}
      aria-label={props.name === undefined ? undefined : gt`Stop ${{ name: props.name }}`}
      onClick={() => void props.onStop()}
    >
      {props.stopping ? (
        <T>Stopping...</T>
      ) : props.all ? (
        <T context="stops all background work">Stop all</T>
      ) : (
        <T context="verb, stops background work">Stop</T>
      )}
    </InlineButton>
  );
}

function BackgroundWorkRow({
  task,
  presented,
  compact,
  ...props
}: BackgroundWorkListProps & {
  readonly task: OrchestrationV2PendingBackgroundTask;
  readonly presented: PendingBackgroundWorkItem;
  readonly compact: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [stoppingAgent, setStoppingAgent] = useState(false);
  const panelId = useId();
  const textRef = useTextCutOffRef();
  const item = backgroundWorkTurnItem(task, props.turnItems);
  const agent = item?.type === "subagent" ? item : undefined;
  const activity = agent?.progress?.replace(/\s+/gu, " ").trim();
  const isCommand =
    item?.type === "command_execution" && commandDisplayText(item.input) === presented.label;
  // The server can end one delegated agent, but a command only together with the rest.
  const stopsAlone =
    !props.showStop &&
    agent !== undefined &&
    agent.remoteChild === undefined &&
    agent.origin === "app_owned";
  const details = {
    environmentId: props.environmentId,
    threadId: props.threadId,
    task,
    turnItems: props.turnItems,
    lineLabel: presented.label,
  };
  return (
    <ThreadNowDisclosureContext value={{ open, setOpen, panelId }}>
      <li>
        <div className="flex h-8 min-w-0 items-center px-1">
          <span
            ref={textRef}
            dir="auto"
            className={cn(
              "min-w-0 flex-1 truncate font-medium text-foreground/85",
              isCommand ? "font-mono text-xs" : "text-sm",
            )}
          >
            {presented.label}
            {activity ? (
              <span className="ms-2 font-normal text-muted-foreground">{activity}</span>
            ) : null}
          </span>
          <span className="ms-3 flex shrink-0 items-center gap-3 text-xs">
            <BackgroundWorkDetailsTrigger {...details} />
            {props.showStop ? (
              <StopButton
                disabled={props.stopDisabled}
                stopping={props.stopping}
                onStop={props.onStop}
              />
            ) : stopsAlone ? (
              <StopButton
                name={presented.label}
                disabled={false}
                stopping={stoppingAgent || props.stopping}
                onStop={async () => {
                  setStoppingAgent(true);
                  await props.onStopSubagent(agent);
                  setStoppingAgent(false);
                }}
              />
            ) : null}
          </span>
          <span
            className={cn(
              "ms-2 flex w-11 shrink-0 justify-end text-2xs tabular-nums",
              props.forUser ? "text-warning-foreground" : "text-info-foreground",
            )}
          >
            {item?.startedAt ? (
              <AgentElapsed
                environmentId={props.environmentId}
                agent={{
                  status: "running",
                  startedAt: DateTime.formatIso(item.startedAt),
                  completedAt: null,
                }}
                compact
              />
            ) : null}
          </span>
          <span aria-hidden className="ms-2 flex w-4 shrink-0 justify-center">
            <TopStatusIcon
              icon={props.forUser ? "waiting" : "working"}
              className={props.forUser ? "text-warning-foreground" : "text-info-foreground"}
            />
          </span>
        </div>
        <BackgroundWorkDetailsPanel
          {...details}
          compact={compact}
          onOpenThread={props.onOpenThread}
        />
      </li>
    </ThreadNowDisclosureContext>
  );
}
