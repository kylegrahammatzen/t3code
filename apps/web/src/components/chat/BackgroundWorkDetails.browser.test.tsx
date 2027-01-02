import "~/index.css";
import { EnvironmentId, NodeId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { CommandOutputView } from "@t3tools/client-runtime/state/command-output";
import { EMPTY_TERMINAL_OUTPUT } from "@t3tools/shared/terminalOutput";
import * as DateTime from "effect/DateTime";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
vi.mock(import("./CommandOutputPanel"), () => ({
  useCommandOutputStreaming: () => true,
  CommandOutputPanel: () => <div>Command output stream</div>,
}));
const commandOutput = (text: string) =>
  Atom.make(
    AsyncResult.success<CommandOutputView, never>({
      output: { ...EMPTY_TERMINAL_OUTPUT, text },
      running: true,
    }),
  );
let commandOutputAtom = commandOutput("");
vi.mock(import("../../state/orchestration"), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orchestrationEnvironment: {
      ...actual.orchestrationEnvironment,
      v2: { ...actual.orchestrationEnvironment.v2, commandOutput: () => commandOutputAtom },
    },
  };
});

import { render } from "../../../test/render";
import { backgroundWorkNowItems } from "./ThreadActivityBanners";
import { ThreadNow } from "./ThreadNow";

it("offers to open a subagent running in a linked environment", async () => {
  const remoteItemId = TurnItemId.make("subagent-item-1");
  await using screen = await render(
    <ThreadNow
      attention={null}
      goal={null}
      work={
        backgroundWorkNowItems({
          environmentId: EnvironmentId.make("mac"),
          threadId: ThreadId.make("parent"),
          tasks: [
            {
              taskId: "remote-task",
              itemId: remoteItemId,
              kind: "subagent",
              description: "Implement Anzen",
            },
          ],
          turnItems: [
            {
              id: remoteItemId,
              threadId: ThreadId.make("parent"),
              runId: null,
              nodeId: null,
              providerThreadId: null,
              providerTurnId: null,
              nativeItemRef: null,
              parentItemId: null,
              ordinal: 1,
              status: "running",
              title: "Implement Anzen",
              startedAt: DateTime.makeUnsafe("2026-11-09T00:00:00Z"),
              completedAt: null,
              updatedAt: DateTime.makeUnsafe("2026-11-09T00:00:00Z"),
              type: "subagent",
              subagentId: NodeId.make("subagent-1"),
              origin: "app_owned",
              driver: ProviderDriverKind.make("remote"),
              providerInstanceId: ProviderInstanceId.make("remote"),
              childThreadId: null,
              remoteChild: {
                environmentId: EnvironmentId.make("boat"),
                threadId: ThreadId.make("remote-child"),
                label: "Boat",
              },
              prompt: "",
              result: null,
            },
          ],
          stopDisabled: false,
          stopping: false,
          onStop: async () => undefined,
          onStopSubagent: async () => undefined,
          onOpenThread: () => undefined,
        }).background
      }
    />,
  );
  await screen.getByRole("button", { name: "Details", exact: true }).click();
  const details = page.getByRole("region", { name: "Background work" });
  const agent = details.getByRole("button", { name: "Open subagent: Implement Anzen" });
  await expect.element(agent.getByText("Running")).toBeVisible();
  await screen.getByRole("button", { name: "Hide", exact: true }).click();
  await expect.element(details).not.toBeInTheDocument();
});

it("offers Details for a task the line already shows only when the line is cut off", async () => {
  const view = (width: number) => (
    <div style={{ width }}>
      <ThreadNow
        attention={null}
        goal={null}
        work={
          backgroundWorkNowItems({
            environmentId: EnvironmentId.make("test"),
            threadId: ThreadId.make("thread"),
            tasks: [
              {
                taskId: "shell-task",
                itemId: TurnItemId.make("shell-item"),
                kind: "command",
                description: "sleep 600 && echo done",
                command: "sleep 600 && echo done",
                awaited: true,
              },
            ],
            // A running command whose output can stream, as OpenCode reports a background shell.
            turnItems: [
              {
                id: TurnItemId.make("shell-item"),
                threadId: ThreadId.make("thread"),
                runId: null,
                nodeId: null,
                providerThreadId: null,
                providerTurnId: null,
                nativeItemRef: null,
                parentItemId: null,
                ordinal: 1,
                status: "running",
                title: null,
                startedAt: null,
                completedAt: null,
                updatedAt: DateTime.makeUnsafe("2026-11-09T00:00:00Z"),
                type: "command_execution",
                input: "sleep 600 && echo done",
              },
            ],
            stopDisabled: false,
            stopping: false,
            onStop: async () => undefined,
            onStopSubagent: async () => undefined,
            onOpenThread: () => undefined,
          }).background
        }
      />
    </div>
  );
  await using screen = await render(view(600));
  await expect.element(page.getByText("sleep 600 && echo done")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Details", exact: true }))
    .not.toBeInTheDocument();

  await screen.rerender(view(160));
  await screen.getByRole("button", { name: "Details", exact: true }).click();
  const details = page.getByRole("region", { name: "Background work" });
  await expect.element(details.getByText("sleep 600 && echo done")).toBeVisible();
  await screen.getByRole("button", { name: "Hide", exact: true }).click();

  // Once the command prints, Details shows its output even when the line fits.
  commandOutputAtom = commandOutput("ready\n");
  await screen.rerender(view(600));
  commandOutputAtom = commandOutput("");
  await screen.rerender(view(601));
  await screen.getByRole("button", { name: "Details", exact: true }).click();
  await expect.element(details.getByText("Command output stream")).toBeVisible();
});

it("keeps the ticking timer out of the alert that says a task waits on you", async () => {
  await using _screen = await render(
    <ThreadNow
      work={null}
      goal={null}
      attention={
        backgroundWorkNowItems({
          environmentId: EnvironmentId.make("test"),
          threadId: ThreadId.make("thread"),
          tasks: [
            {
              taskId: "sign-in",
              itemId: TurnItemId.make("sign-in-item"),
              kind: "command",
              description: "Wait for sign-in",
              awaited: true,
              needsUserAction: true,
            },
          ],
          turnItems: [
            {
              id: TurnItemId.make("sign-in-item"),
              threadId: ThreadId.make("thread"),
              runId: null,
              nodeId: null,
              providerThreadId: null,
              providerTurnId: null,
              nativeItemRef: {
                driver: ProviderDriverKind.make("claudeAgent"),
                nativeId: "sign-in",
                strength: "strong",
              },
              parentItemId: null,
              ordinal: 1,
              status: "running",
              title: null,
              startedAt: DateTime.makeUnsafe("2026-11-09T00:00:00Z"),
              completedAt: null,
              updatedAt: DateTime.makeUnsafe("2026-11-09T00:00:00Z"),
              type: "command_execution",
              input: "wait-for-sign-in",
            },
          ],
          stopDisabled: false,
          stopping: false,
          onStop: async () => undefined,
          onStopSubagent: async () => undefined,
          onOpenThread: () => undefined,
        }).userAction
      }
    />,
  );
  await expect
    .element(page.getByRole("alert").getByText("Waiting on you", { exact: false }))
    .toBeVisible();
  const timer = page.getByText(/^\d+(h|m|s)$/);
  await expect.element(timer).toBeVisible();
  // Every tick inside an alert is announced again.
  expect(timer.element().closest("[aria-live], [role]")?.getAttribute("role")).not.toBe("alert");
});

it("lists every running task, and stops what the server can stop", async () => {
  const startedAt = DateTime.makeUnsafe("2026-11-09T00:00:00Z");
  const base = {
    threadId: ThreadId.make("thread"),
    runId: null,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 1,
    status: "running" as const,
    startedAt,
    completedAt: null,
    updatedAt: startedAt,
  };
  const command = (id: string, description: string, needsUserAction = false) => ({
    task: {
      taskId: id,
      itemId: TurnItemId.make(id),
      kind: "command" as const,
      description,
      command: `run ${id}`,
      ...(needsUserAction ? { needsUserAction: true as const } : {}),
    },
    item: {
      ...base,
      id: TurnItemId.make(id),
      title: null,
      type: "command_execution" as const,
      input: `run ${id}`,
    },
  });
  const agent = {
    task: {
      taskId: "agent",
      itemId: TurnItemId.make("agent"),
      kind: "subagent" as const,
      description: "Review the change",
    },
    item: {
      ...base,
      id: TurnItemId.make("agent"),
      title: "Review the change",
      type: "subagent" as const,
      subagentId: NodeId.make("agent-node"),
      origin: "app_owned" as const,
      driver: ProviderDriverKind.make("codex"),
      providerInstanceId: ProviderInstanceId.make("codex"),
      childThreadId: null,
      prompt: "",
      result: null,
    },
  };
  const onStop = vi.fn(async () => undefined);
  const onStopSubagent = vi.fn(async () => undefined);
  const view = (...work: Array<ReturnType<typeof command> | typeof agent>) => {
    const { userAction, background } = backgroundWorkNowItems({
      environmentId: EnvironmentId.make("test"),
      threadId: ThreadId.make("thread"),
      tasks: work.map(({ task }) => task),
      turnItems: work.map(({ item }) => item),
      stopDisabled: false,
      stopping: false,
      onStop,
      onStopSubagent,
      onOpenThread: () => undefined,
    });
    return (
      <div style={{ width: 700 }}>
        <ThreadNow attention={userAction} work={background} goal={null} />
      </div>
    );
  };
  const build = command("build", "Build both versions and check that they start");
  const signIn = command("sign-in", "Sign in to finish the deploy", true);

  await using screen = await render(view(build, command("tests", "Run the tests"), agent, signIn));
  const running = screen.getByRole("list", { name: "Running" });
  expect(running.element().children).toHaveLength(3);
  await expect
    .element(screen.getByRole("list", { name: "Waiting on you" }).getByText(/Sign in/))
    .toBeVisible();

  // The server ends commands together but can end one agent, so only the agent has its own Stop.
  expect(running.getByRole("button", { name: /^Stop/ }).elements()).toHaveLength(1);
  await running.getByRole("button", { name: "Stop Review the change" }).click();
  expect(onStopSubagent).toHaveBeenCalledWith(agent.item);
  expect(onStop).not.toHaveBeenCalled();
  await screen.getByRole("button", { name: "Stop all" }).click();
  expect(onStop).toHaveBeenCalledOnce();

  // Details opens under its own row.
  const row = running.getByRole("listitem").filter({ hasText: "Build both versions" });
  await row.getByRole("button", { name: "Details" }).click();
  await expect.element(row.getByText("run build")).toBeVisible();
  expect(page.getByRole("region", { name: "Background work" }).elements()).toHaveLength(1);

  await screen.getByRole("button", { name: "Running 3" }).click();
  await expect.element(running).not.toBeInTheDocument();

  // Alone, a command's own Stop ends exactly it.
  await screen.rerender(view(build));
  await screen.getByRole("button", { name: "Running 1" }).click();
  await running.getByRole("button", { name: "Stop", exact: true }).click();
  expect(onStop).toHaveBeenCalledTimes(2);
  await expect.element(screen.getByRole("button", { name: "Stop all" })).not.toBeInTheDocument();
});
