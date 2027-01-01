import "~/index.css";
import { EnvironmentId, NodeId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadFamily } from "@t3tools/contracts/orchestrationV2";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as Cause from "effect/Cause";
import * as DateTime from "effect/DateTime";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

const state = vi.hoisted(() => ({
  projection: null as unknown,
  commandSucceeds: false,
  relatedShells: [] as unknown[],
  remoteShells: new Map<string, { title: string }>(),
  connectedEnvironment: null as EnvironmentId | null,
  family: null as OrchestrationV2ThreadFamily | null,
  familyQuery: {},
  providers: new Map<EnvironmentId, ReadonlyArray<ServerProvider>>(),
  threadTitles: {} as Record<string, string>,
  threadTitlesLookup: "settled" as "settled" | "pending" | "failed",
  archivedThreads: [] as unknown[],
}));

vi.mock(import("../../state/query"), async (original) => ({
  ...(await original()),
  useEnvironmentQuery: ((atom: unknown) =>
    atom === null
      ? { data: null, isSuccess: false, isPending: false }
      : atom === state.familyQuery || state.threadTitlesLookup === "settled"
        ? {
            data: atom === state.familyQuery ? state.family : state.threadTitles,
            isSuccess: true,
            isPending: false,
            error: null,
          }
        : {
            data: null,
            isSuccess: false,
            isPending: state.threadTitlesLookup === "pending",
            error: state.threadTitlesLookup === "failed" ? "Lookup failed" : null,
          }) as never,
}));

vi.mock(import("../../state/orchestration"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    orchestrationEnvironment: {
      ...actual.orchestrationEnvironment,
      threadFamily: () => state.familyQuery as never,
    },
  };
});

vi.mock(import("@effect/atom-react"), async (original) => ({
  ...(await original()),
  useAtomValue: (() => false) as never,
}));

vi.mock(import("../../state/entities"), () => ({
  useReopenedRemoteTasks: () => new Set(),
  useQuietThreadShell: ((ref: { environmentId: EnvironmentId; threadId: ThreadId } | null) =>
    ref ? (state.remoteShells.get(`${ref.environmentId}/${ref.threadId}`) ?? null) : null) as never,
  useQuietThreadShellSelector: ((
    ref: { environmentId: EnvironmentId; threadId: ThreadId } | null,
    select: (shell: { title: string } | null) => unknown,
  ) =>
    select(
      ref ? (state.remoteShells.get(`${ref.environmentId}/${ref.threadId}`) ?? null) : null,
    )) as never,
  useQuietThreadProjection: () => null,
  useThreadOutline: ((ref: unknown) =>
    ref === null ? null : { projection: state.projection }) as never,
  useThreadRelationshipShells: (() =>
    state.projection === null
      ? []
      : [(state.projection as { thread: unknown }).thread, ...state.relatedShells]) as never,
  useProjects: (() => []) as never,
  useHiddenThreadKeys: (() => new Set()) as never,
  useAnyEnvironmentHiding: (() => false) as never,
  useExcludedSubagentIds: () => null,
  useThreadHasSubagents: (() => false) as never,
}));
vi.mock(import("../../state/environments"), () => ({
  // The click rule reads the client setting, whose module asks for these.
  useEnvironments: (() => []) as never,
  usePrimaryEnvironment: (() => null) as never,
  useEnvironmentLabel: ((id: EnvironmentId | null) =>
    id !== null && id === state.connectedEnvironment ? "Linked machine" : null) as never,
  useEnvironmentConnected: ((id: EnvironmentId | null) =>
    id !== null && id === state.connectedEnvironment) as never,
  useEnvironmentProvidersIgnoringCheckedAt: () => state.providers,
}));
vi.mock(import("../../state/peerLinks"), () => ({
  peerLinkEnvironment: { readThread: {} } as never,
  useLinkedEnvironments: (() => new Map()) as never,
}));
vi.mock(import("../../lib/archivedThreadsState"), () => ({
  useArchivedThreadSnapshots: (() => ({
    snapshots: [{ environmentId: "environment", snapshot: { threads: state.archivedThreads } }],
  })) as never,
}));
vi.mock(import("../../state/use-atom-command"), () => ({
  useAtomCommand: (() => async () =>
    state.commandSucceeds
      ? AsyncResult.success(undefined)
      : AsyncResult.failure(Cause.fail(new Error("Connection lost")))) as never,
}));

import { scopeThreadRef } from "@t3tools/client-runtime/environment";

import { render } from "../../../test/render";
import { isMacPlatform } from "../../lib/utils";
import { selectThreadRightPanelState, useRightPanelStore } from "../../rightPanelStore";
import { makeThreadProjectionFixture } from "../../test-fixtures";
import { ToastProvider } from "../ui/toast";
import { ThreadRelationshipsPanel } from "./ThreadRelationshipsControl";

const environmentId = EnvironmentId.make("environment");
const threadId = ThreadId.make("fork");

function setup() {
  useRightPanelStore.setState(useRightPanelStore.getInitialState());
  state.commandSucceeds = false;
  state.relatedShells = [];
  state.remoteShells.clear();
  state.connectedEnvironment = null;
  state.family = null;
  state.providers = new Map();
  state.threadTitles = { source: "Source" };
  state.threadTitlesLookup = "settled";
  state.archivedThreads = [];
  state.projection = {
    thread: {
      id: threadId,
      title: "Fork",
      activeProviderThreadId: null,
      lineage: { parentThreadId: ThreadId.make("source"), relationshipToParent: "fork" },
      forkedFrom: null,
    },
    runs: [{ id: "run", ordinal: 1, status: "completed" }],
    subagents: [],
    contextTransfers: [],
    providerThreads: [],
    providerSessions: [{ id: "session", status: "ready" }],
  };
}

it.each([["merge", "Could not merge back"]])(
  "clears the previous %s error after a successful retry",
  async (action, title) => {
    setup();
    await using screen = await render(
      <ToastProvider timeout={0}>
        <ThreadRelationshipsPanel
          environmentId={environmentId}
          threadId={threadId}
          showLineage
          showSideChats
        />
      </ToastProvider>,
      { router: "/environment/fork" },
    );

    const runAction = async () => {
      if (action === "merge") {
        await screen.getByRole("button", { name: "Merge back to source conversation" }).click();
      } else {
        await screen.getByRole("button", { name: "More thread actions" }).click();
        await page.getByRole("menuitem", { name: "Disconnect agent session" }).click();
      }
    };

    await runAction();
    await expect.element(page.getByText(title, { exact: true })).toBeVisible();
    expect(screen.router?.state.location.pathname).toBe("/environment/fork");

    state.commandSucceeds = true;
    await runAction();

    await expect.element(page.getByText(title, { exact: true })).not.toBeInTheDocument();
    await vi.waitFor(() => {
      expect(screen.router?.state.location.pathname).toBe(
        action === "merge" ? "/environment/source" : "/environment/fork",
      );
    });
    if (action === "disconnect") {
      await expect
        .element(screen.getByRole("button", { name: "More thread actions" }))
        .toBeEnabled();
    }
  },
);

it("waits for the title lookup before showing a transfer whose thread has no shell", async () => {
  setup();
  const deletedSideChat = "deleted-side-chat";
  state.projection = {
    ...(state.projection as object),
    contextTransfers: [
      {
        sourceThreadId: threadId,
        targetThreadId: ThreadId.make(deletedSideChat),
        status: "completed",
      },
    ],
  };
  const panel = (
    <ThreadRelationshipsPanel
      environmentId={environmentId}
      threadId={threadId}
      showLineage
      showSideChats
    />
  );

  state.threadTitlesLookup = "pending";
  const pending = await render(panel);
  await expect.element(pending.getByText("source", { exact: true })).toBeVisible();
  expect(pending.container.textContent).not.toContain(deletedSideChat);
  await pending[Symbol.asyncDispose]();

  state.threadTitlesLookup = "failed";
  await using failed = await render(panel);
  await expect.element(failed.getByText(deletedSideChat, { exact: true })).toBeVisible();
});

function makeLineageAgent(
  projection: ReturnType<typeof makeThreadProjectionFixture>,
  title: string,
  status: "running" | "completed",
  childThreadId = ThreadId.make(title + "-child"),
) {
  return {
    id: NodeId.make(title),
    threadId: projection.thread.id,
    runId: null,
    parentNodeId: NodeId.make("parent"),
    origin: "app_owned",
    createdBy: "agent",
    driver: "codex",
    providerInstanceId: projection.thread.providerInstanceId,
    providerThreadId: null,
    childThreadId,
    nativeTaskRef: null,
    prompt: "Inspect the change",
    title,
    model: null,
    status,
    result: null,
    startedAt: null,
    completedAt: status === "running" ? null : projection.thread.updatedAt,
    updatedAt: projection.thread.updatedAt,
  };
}

it("uses Inbox motion when a running agent moves into Previous agents", async () => {
  setup();
  const projection = makeThreadProjectionFixture();
  const agents = [
    makeLineageAgent(projection, "Headwear", "running"),
    makeLineageAgent(projection, "Boots", "running"),
  ];
  state.projection = { ...projection, subagents: agents };
  const panel = (showSideChats: boolean) => (
    <ThreadRelationshipsPanel
      environmentId={environmentId}
      threadId={projection.thread.id}
      showLineage
      showSideChats={showSideChats}
    />
  );
  await using screen = await render(panel(true));
  const list = screen.getByRole("list", { name: "Related threads" }).element();
  const first = list.querySelector("li")!;
  const second = first.nextElementSibling!;
  const finished = agents.find(({ title }) => first.textContent?.includes(title))!;
  const height = first.offsetHeight;
  const slide = vi.spyOn(second, "animate");
  state.projection = {
    ...projection,
    subagents: agents.map((row) =>
      row === finished ? makeLineageAgent(projection, row.title, "completed") : row,
    ),
  };
  await screen.rerender(panel(false));
  expect(slide).toHaveBeenCalledWith(
    [{ transform: `translateY(${height}px)` }, { transform: "translateY(0px)" }],
    expect.objectContaining({ duration: 150, easing: "ease-out" }),
  );
  await expect.poll(() => list.children.length).toBe(1);
  const toggle = screen.getByRole("button", { name: /Previous agents/ });
  await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
  await expect
    .element(screen.getByRole("button", { name: new RegExp(finished.title) }))
    .toBeVisible();
  await toggle.click();
  await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
});

it("groups agents like the sidebar, with the status before the provider", async () => {
  setup();
  const projection = makeThreadProjectionFixture();
  const running = {
    ...makeLineageAgent(projection, "Headwear", "running"),
    startedAt: projection.thread.updatedAt,
  };
  state.projection = {
    ...projection,
    subagents: [running, makeLineageAgent(projection, "Palettes", "completed")],
  };
  await using screen = await render(
    <div style={{ width: 280 }}>
      <ThreadRelationshipsPanel
        environmentId={environmentId}
        threadId={projection.thread.id}
        showLineage
        showSideChats
      />
    </div>,
  );
  const live = screen.getByRole("button", { name: /^Headwear/ });
  const done = screen.getByRole("button", { name: /^Palettes/ });
  const center = (element: Element) => {
    const { left, width } = element.getBoundingClientRect();
    return left + width / 2;
  };
  const parts = [live, done].map((row) => {
    const status = row.element().querySelector("[data-agent-status]")!;
    return { status: center(status), provider: center(status.nextElementSibling!) };
  });
  expect(parts[0]!.status).toBeLessThan(parts[0]!.provider);
  expect(parts[1]).toEqual(parts[0]);
  const stop = screen.getByRole("button", { name: "Stop subagent Headwear" });
  expect(center(stop.element())).toBeCloseTo(parts[0]!.status, 0);

  const heading = screen.getByRole("button", { name: "Running 1" });
  expect(center(heading.element().querySelector("svg")!)).toBeCloseTo(parts[0]!.provider, 0);
  await heading.click();
  await expect.element(heading).toHaveAttribute("aria-expanded", "false");
  await expect.element(live).not.toBeInTheDocument();
  await expect.element(done).toBeVisible();
  await heading.click();
  await expect.element(live).toBeVisible();
});

it("scrolls the agent list to the rows Show more adds", async () => {
  setup();
  const projection = makeThreadProjectionFixture();
  state.projection = {
    ...projection,
    subagents: Array.from({ length: 30 }, (_, index) =>
      makeLineageAgent(projection, `Agent ${index}`, "completed"),
    ),
  };
  await using screen = await render(
    <div style={{ width: 280 }}>
      <ThreadRelationshipsPanel
        environmentId={environmentId}
        threadId={projection.thread.id}
        showLineage
        showSideChats
      />
    </div>,
  );
  const list = screen.getByRole("list", { name: "Related threads" }).element();
  for (const shown of [6, 18]) {
    expect(list.children).toHaveLength(shown);
    await screen.getByRole("button", { name: /^Show 12/ }).click();
    await vi.waitFor(() => {
      const top = list.children[shown]!.getBoundingClientRect().top;
      expect(top - list.getBoundingClientRect().top).toBeCloseTo(32, 0);
    });
  }
  // Back at the top of a long list, nothing above it is hidden, so only the bottom fades.
  const fade = () => getComputedStyle(list).getPropertyValue("--virtualized-scroll-fade-mask");
  expect(fade()).toMatch(/transparent,\s*black/);
  list.scrollTop = 0;
  await vi.waitFor(() => expect(fade()).not.toMatch(/transparent,\s*black/));
  expect(list.clientHeight % 32).toBe(0);
});

it("counts the tasks an agent left running, in a row the list never cuts in half", async () => {
  setup();
  const projection = makeThreadProjectionFixture();
  const agents = Array.from({ length: 12 }, (_, index) =>
    makeLineageAgent(projection, `Agent ${index}`, "running"),
  );
  const command = (taskId: string) => ({ taskId, kind: "command" });
  const shellWith = (index: number, pendingBackgroundTasks: unknown[]) => ({
    ...projection.thread,
    id: agents[index]!.childThreadId,
    title: `Agent ${index}`,
    lineage: {
      parentThreadId: projection.thread.id,
      rootThreadId: projection.thread.id,
      relationshipToParent: "subagent",
    },
    forkedFrom: null,
    pendingBackgroundTasks,
  });
  const watch = { taskId: "pull-request-watch:github.com/a/b#1", kind: "monitor" };
  state.projection = { ...projection, subagents: agents };
  state.relatedShells = [
    shellWith(0, [command("a"), command("b"), watch]),
    shellWith(1, [command("c")]),
    shellWith(2, [watch]),
  ];
  const panel = (key: string) => (
    <div key={key} style={{ width: 280 }}>
      <ThreadRelationshipsPanel
        environmentId={environmentId}
        threadId={projection.thread.id}
        showLineage
        showSideChats
      />
    </div>
  );
  await using screen = await render(panel("busy"));
  const row = (name: RegExp) => screen.getByRole("button", { name }).element();
  await expect.element(screen.getByText("2 tasks running", { exact: true })).toBeVisible();
  await expect.element(screen.getByText("1 task running", { exact: true })).toBeVisible();
  expect(screen.container.querySelectorAll("[data-agent-running-tasks]")).toHaveLength(2);

  // The task line adds height below the title and leaves the title where other rows have it.
  const titleOffset = (button: Element) =>
    button.querySelector("[dir]")!.getBoundingClientRect().top - button.getBoundingClientRect().top;
  const busy = row(/^Agent 0/);
  const quiet = row(/^Agent 2/);
  expect(busy.getBoundingClientRect().height).toBe(48);
  expect(quiet.getBoundingClientRect().height).toBe(32);
  expect(titleOffset(busy)).toBeCloseTo(titleOffset(quiet), 0);

  await screen.getByRole("button", { name: /^Show 6/ }).click();
  const list = screen.getByRole("list", { name: "Related threads" }).element();
  expect(list.children).toHaveLength(12);
  list.scrollTop = 0;
  const ends = [...list.children].map((child) => {
    const { offsetTop, offsetHeight } = child as HTMLElement;
    return offsetTop + offsetHeight;
  });
  expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
  expect(ends).toContain(list.clientHeight);

  state.relatedShells = [shellWith(0, []), shellWith(1, [])];
  await screen.rerender(panel("quiet"));
  await expect.element(screen.getByText(/tasks? running/)).not.toBeInTheDocument();
});

it("opens an idle child beside the thread, and in its place with the modifier", async () => {
  setup();
  const projection = makeThreadProjectionFixture();
  const childId = ThreadId.make("omitted-child");
  const environmentId = EnvironmentId.make("local");
  state.projection = {
    ...projection,
    subagents: [makeLineageAgent(projection, "Idle child", "completed", childId)],
  };
  await using screen = await render(
    <ThreadRelationshipsPanel
      environmentId={environmentId}
      threadId={projection.thread.id}
      showLineage
      showSideChats
    />,
  );
  const child = screen.getByRole("button", { name: /Idle child/ });
  await expect.element(child).toBeEnabled();
  const panelRef = scopeThreadRef(environmentId, projection.thread.id);
  const panel = () =>
    selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, panelRef);
  await child.click();
  expect(panel()).toMatchObject({
    isOpen: true,
    activeSurfaceId: "thread:omitted-child",
    surfaces: [{ kind: "thread", threadId: childId }],
  });
  expect(screen.router?.state.location.pathname).toBe("/");
  // Idle children can be omitted from the shell; the route loads the child's own detail.
  await child.click({ modifiers: [isMacPlatform(navigator.platform) ? "Meta" : "Control"] });
  await vi.waitFor(() =>
    expect(screen.router?.state.location.pathname).toBe("/local/omitted-child"),
  );
  expect(panel().surfaces).toHaveLength(1);
});

it("lays a right-to-left parent thread title out right to left", async () => {
  setup();
  const parentTitle = "مراجعة صفحة الإعدادات قبل إطلاق النسخة الجديدة";
  state.threadTitles = { source: parentTitle };
  await using screen = await render(
    <ThreadRelationshipsPanel
      environmentId={environmentId}
      threadId={threadId}
      showLineage
      showSideChats
    />,
  );
  const title = screen.getByText(parentTitle, { exact: true });
  await expect.element(title).toBeVisible();
  expect(title.element().getAttribute("dir")).toBe("rtl");
});

it("lays a right-to-left title out right to left in the Agents row tooltip", async () => {
  setup();
  const parentTitle = "مراجعة صفحة الإعدادات قبل إطلاق النسخة الجديدة (v2)";
  state.threadTitles = { source: parentTitle };
  await using screen = await render(
    <ThreadRelationshipsPanel
      environmentId={environmentId}
      threadId={threadId}
      showLineage
      showSideChats
    />,
  );
  await screen.getByText(parentTitle, { exact: true }).hover();
  const tooltipTitle = page.getByText(parentTitle, { exact: true }).last();
  await vi.waitFor(() => {
    expect(page.getByText(parentTitle, { exact: true }).all()).toHaveLength(2);
  });
  await expect.element(tooltipTitle).toBeVisible();
  expect(tooltipTitle.element().closest("button")).toBeNull();
  expect(tooltipTitle.element().getAttribute("dir")).toBe("rtl");
});

it("shows a queued follow-up to a linked-environment thread in that thread's one row", async () => {
  setup();
  const projection = makeThreadProjectionFixture();
  const remoteChild = {
    environmentId: EnvironmentId.make("linked"),
    threadId: ThreadId.make("remote-thread"),
    label: "Linked machine",
  };
  const task = (id: string, status: string, startedAt: string, completedAt: string | null) => ({
    id: NodeId.make(id),
    threadId: projection.thread.id,
    runId: null,
    parentNodeId: NodeId.make("parent"),
    origin: "app_owned",
    createdBy: "agent",
    driver: "claudeAgent",
    providerInstanceId: projection.thread.providerInstanceId,
    providerThreadId: null,
    childThreadId: null,
    remoteChild,
    nativeTaskRef: null,
    prompt: id,
    title: "Remote work",
    model: null,
    status,
    result: null,
    startedAt: DateTime.makeUnsafe(startedAt),
    completedAt: completedAt === null ? null : DateTime.makeUnsafe(completedAt),
    updatedAt: DateTime.makeUnsafe(startedAt),
  });
  state.remoteShells.set("linked/remote-thread", { title: "Remote work" });
  state.projection = {
    ...projection,
    subagents: [
      task("delegate", "completed", "2026-12-17T12:45:00.000Z", "2026-12-17T13:10:59.000Z"),
      task("follow-up-1", "running", "2026-12-17T13:11:37.000Z", null),
      task("follow-up-2", "pending", "2026-12-17T13:15:09.000Z", null),
    ],
  };
  await using screen = await render(
    <ThreadRelationshipsPanel
      environmentId={environmentId}
      threadId={projection.thread.id}
      showLineage
      showSideChats
    />,
  );
  await expect.element(screen.getByRole("heading", { name: "Agents", exact: true })).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "Running 1" })).toBeVisible();
  // Completed attempts for the same remote thread must not duplicate the active row.
  expect(screen.getByRole("button", { name: /Remote work/ }).all()).toHaveLength(1);
});

it("formats subagent tooltip previews as plain text and hides completion placeholders", async () => {
  setup();
  const projection = makeThreadProjectionFixture();
  const completed = (id: string, title: string, result: string) => ({
    id: NodeId.make(id),
    threadId: projection.thread.id,
    runId: null,
    parentNodeId: NodeId.make("parent"),
    origin: "app_owned",
    createdBy: "agent",
    driver: "codex",
    providerInstanceId: projection.thread.providerInstanceId,
    providerThreadId: null,
    childThreadId: ThreadId.make(id),
    nativeTaskRef: null,
    prompt: title,
    title,
    model: null,
    status: "completed",
    result,
    startedAt: null,
    completedAt: projection.thread.updatedAt,
    updatedAt: projection.thread.updatedAt,
  });
  state.projection = {
    ...projection,
    subagents: [
      completed("md-child", "Markdown child", "## Heading\n**Result:** fixed `src/*.ts`"),
      completed("placeholder-child", "Placeholder child", "Child task ended with status completed"),
    ],
  };
  await using screen = await render(
    <ThreadRelationshipsPanel
      environmentId={environmentId}
      threadId={projection.thread.id}
      showLineage
      showSideChats
    />,
  );

  const waitForTooltip = async (title: string) => {
    let text = "";
    await vi.waitFor(() => {
      const popup = document.querySelector("[data-slot='tooltip-popup']");
      expect(popup?.textContent).toContain(title);
      text = popup?.textContent ?? "";
    });
    return text;
  };

  await screen.getByRole("button", { name: /Markdown child/ }).hover();
  const markdownTooltip = await waitForTooltip("Markdown child");
  expect(markdownTooltip).toContain("Heading Result: fixed src/*.ts");
  expect(markdownTooltip).not.toContain("## Heading");
  expect(markdownTooltip).not.toContain("**Result:**");

  await screen.getByRole("button", { name: /Placeholder child/ }).hover();
  const placeholderTooltip = await waitForTooltip("Placeholder child");
  expect(placeholderTooltip).not.toContain("Child task ended with status completed");
});
