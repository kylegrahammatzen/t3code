import "~/index.css";
import { StrictMode } from "react";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { act, render } from "../../../test/render";
import { useRightPanelStore } from "../../rightPanelStore";
import { PopoverCreateHandle } from "../ui/popover";
import { ChatCanvasContext } from "./ChatCanvasContext";
import { resolveChatCanvasLayout } from "./chatCanvasLayout";
import { ThreadDetailsCard } from "./ThreadDetailsCard";

vi.mock(import("~/state/query"), async (original) => ({
  ...(await original()),
  useEnvironmentQuery: () => ({ data: null, error: null }) as never,
}));
const threadB: ScopedThreadRef = {
  environmentId: EnvironmentId.make("environment"),
  threadId: ThreadId.make("thread-b"),
};
const container = { width: 1200, height: 800 };
const placement = { x: 920, y: 0, right: 0, width: 280, height: 400 } as const;

function setup() {
  useRightPanelStore.setState({ threadPanelVisibilityByThreadKey: {} });
  const anchor = document.createElement("div");
  document.body.append(anchor);
  return {
    anchor: { current: anchor },
    handle: PopoverCreateHandle(),
    [Symbol.dispose]: () => anchor.remove(),
  };
}

function Card({
  threadRef,
  inline,
  fixture,
  dockHost,
  rows = 1,
  automationRows = 0,
  serverOverflowRows = 0,
  issueListRows = 0,
}: {
  threadRef: ScopedThreadRef;
  inline: boolean;
  fixture: ReturnType<typeof setup>;
  dockHost?: HTMLElement;
  /** Rows of 100px shown at full density. Compact always takes 50px. */
  rows?: number;
  /** Rows of 100px in an automations list shown at full density. */
  automationRows?: number;
  /** Rows of 100px that expanded server lists add, which density ignores. */
  serverOverflowRows?: number;
  /** Rows of 100px that expanded linked issues add, which density ignores. */
  issueListRows?: number;
}) {
  return (
    // The web root renders in StrictMode, which re-runs ref callbacks on every mount.
    <StrictMode>
      <ChatCanvasContext
        value={{
          container,
          lane: { padding: 48, minChatWidth: 640 },
          layout: resolveChatCanvasLayout({ container, preview: null }),
          previewKey: null,
          measureDetailsCard: () => {},
          detailsCardTopInset: 0,
          preferredDetailsCard: placement,
          detailsCardPlacement: inline ? placement : null,
        }}
      >
        <ThreadDetailsCard
          threadRef={threadRef}
          anchor={fixture.anchor}
          dockHost={dockHost}
          handle={fixture.handle}
          contentKey={String(rows)}
        >
          {(density) => (
            <>
              <p style={{ height: density === "full" ? rows * 100 : 50 }}>
                Details for {threadRef.threadId}
              </p>
              <button type="button" aria-roledescription="sortable" aria-pressed="false">
                Grip
              </button>
              {density === "full" && automationRows > 0 ? (
                <section data-thread-automations-panel style={{ height: automationRows * 100 }} />
              ) : null}
              {density === "full" && serverOverflowRows > 0 ? (
                <div
                  data-thread-details-server-overflow
                  style={{ height: serverOverflowRows * 100 }}
                />
              ) : null}
              {issueListRows > 0 ? (
                <div data-thread-details-issue-list style={{ height: issueListRows * 100 }} />
              ) : null}
            </>
          )}
        </ThreadDetailsCard>
      </ChatCanvasContext>
    </StrictMode>
  );
}

it("keeps Environment outside the right panel until the details collapse", async () => {
  using fixture = setup();
  await page.viewport(1440, 900);
  const workspace = document.createElement("div");
  workspace.dataset.workspaceCards = "";
  workspace.style.cssText = "position: relative; width: 1200px; height: 500px";
  const panel = document.createElement("div");
  panel.className = "right-0";
  panel.dataset.previewPanelMode = "inline";
  panel.dataset.previewPanelMaximized = "false";
  panel.style.cssText = "position: absolute; width: 420px; top: 0; bottom: 0";
  workspace.append(panel);
  fixture.anchor.current.append(workspace);

  const view = (inline: boolean) => (
    <Card threadRef={threadB} inline={inline} fixture={fixture} dockHost={workspace} />
  );
  await using screen = await render(view(true));
  const details = workspace.querySelector<HTMLElement>('[data-thread-details-panel="inline"]')!;
  expect(details.parentElement).toBe(workspace);
  const edge = workspace.getBoundingClientRect().right;
  expect(details.getBoundingClientRect().right).toBe(edge);
  expect(panel.getBoundingClientRect().right).toBe(details.getBoundingClientRect().left);
  panel.style.width = "560px";
  expect(details.getBoundingClientRect().right).toBe(edge);
  expect(panel.getBoundingClientRect().right).toBe(details.getBoundingClientRect().left);

  await screen.rerender(view(false));
  expect(details.isConnected).toBe(false);
  expect(panel.getBoundingClientRect().right).toBe(edge);
});

it("slides toggled details out and back, but not on a thread switch", async () => {
  using fixture = setup();
  const workspace = document.createElement("div");
  workspace.dataset.workspaceCards = "";
  workspace.dataset.panelAnimations = "true";
  workspace.style.cssText =
    "position: relative; overflow: hidden; width: 1200px; height: 500px; --panel-animation-duration: 200ms";
  const host = document.createElement("div");
  host.dataset.workspaceCards = "";
  host.style.cssText = "position: absolute; inset: 0";
  workspace.append(host);
  fixture.anchor.current.append(workspace);
  const threadA = { ...threadB, threadId: ThreadId.make("thread-a") };
  const view = (threadRef: ScopedThreadRef) => (
    <Card threadRef={threadRef} inline fixture={fixture} dockHost={host} />
  );
  const details = () => host.querySelector<HTMLElement>('[data-thread-details-panel="inline"]');
  const toggle = (open: boolean) =>
    act(() => useRightPanelStore.getState().setThreadPanelOpen(threadB, "inline", open));
  await using screen = await render(view(threadB));
  const element = details()!;
  expect(element.dataset.detailsSlide).toBeUndefined();

  await toggle(false);
  expect(element.dataset.detailsSlide).toBe("closing");
  expect(element.inert).toBe(true);
  await expect.poll(() => element.isConnected).toBe(false);

  await toggle(true);
  expect(details()!.dataset.detailsSlide).toBe("opening");
  await expect.poll(() => details()!.dataset.detailsSlide).toBeUndefined();

  await toggle(false);
  await expect.poll(details).toBeNull();
  await screen.rerender(view(threadA));
  expect(details()!.dataset.detailsSlide).toBeUndefined();
});

it("reopens after a normal close", async () => {
  using fixture = setup();
  await using _screen = await render(<Card threadRef={threadB} inline={false} fixture={fixture} />);
  const setOpen = (open: boolean) =>
    act(() => useRightPanelStore.getState().setThreadPanelOpen(threadB, "popover", open));
  await setOpen(true);
  await expect.element(page.getByText("Details for thread-b")).toBeVisible();
  await setOpen(false);
  await expect.element(page.getByText("Details for thread-b")).not.toBeInTheDocument();
  await setOpen(true);
  await expect.element(page.getByText("Details for thread-b")).toBeVisible();
});
