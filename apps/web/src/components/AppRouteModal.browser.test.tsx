import { RegistryContext } from "@effect/atom-react";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { USAGE_CONTRACT_VERSION } from "@t3tools/contracts/usage";
import { mergeUsage } from "@t3tools/shared/usageMerge";
import { redirect, useLocation } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../test/render";
import { useCommitOnBlur } from "../hooks/useCommitOnBlur";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { useUsage } from "../state/usage";
import { AppRouteModal } from "./AppRouteModal";
import { UsagePage } from "./usage/UsagePage";
import { PROVIDER_ORDER, PROVIDER_PRESENTATION } from "./usage/usageProviders";

vi.mock(import("../state/usage"), () => ({ useUsage: vi.fn() }));
vi.mock(import("./usage/usagePagePreferences"), () => ({
  readUsagePagePreferences: () => ({ metric: "limits", windowDays: 30 }),
  saveUsagePagePreferences: vi.fn(),
}));

vi.mock("./chat/GlobalVoiceInputIndicator", () => ({ GlobalVoiceInputIndicator: () => null }));

function CommitOnBlurField({ onCommit }: { onCommit: (next: string) => void }) {
  return <input aria-label="Instructions" {...useCommitOnBlur("", onCommit)} />;
}

describe("AppRouteModal", () => {
  it("commits a focused field when Esc closes it", async () => {
    const onCommit = vi.fn();
    await using _screen = await render(
      <AppRouteModal label="Settings">
        <CommitOnBlurField onCommit={onCommit} />
      </AppRouteModal>,
      { router: "/settings/general" },
    );

    await page.getByRole("textbox", { name: "Instructions" }).fill("Keep titles short");
    await userEvent.keyboard("{Escape}");

    expect(onCommit).toHaveBeenCalledWith("Keep titles short");
  });

  // regression: #42075. Navigation: Back (mod+[) leaves the Settings route without closing the dialog.
  it("commits a focused field when the route goes back", async () => {
    const onCommit = vi.fn();
    function SettingsRoute() {
      const pathname = useLocation({ select: (location) => location.pathname });
      return pathname.startsWith("/settings") ? (
        <AppRouteModal label="Settings">
          <CommitOnBlurField onCommit={onCommit} />
        </AppRouteModal>
      ) : null;
    }
    await using screen = await render(<SettingsRoute />, { router: "/" });
    // The app redirects /settings, and the router skips onBeforeNavigate after a redirect.
    screen.router!.routeTree.update({
      beforeLoad: ({ location }: { location: { pathname: string } }) => {
        if (location.pathname === "/settings") throw redirect({ to: "/settings/general" });
      },
    });
    await screen.router!.navigate({ to: "/settings" });

    await page.getByRole("textbox", { name: "Instructions" }).fill("Keep titles short");
    screen.router!.history.back();

    await expect.element(page.getByRole("dialog", { name: "Settings" })).not.toBeInTheDocument();
    expect(onCommit).toHaveBeenCalledWith("Keep titles short");
  });

  it("keeps Usage centered and scrolls long provider lists without moving the header", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1280, 1100);
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    const environments = [
      {
        environmentId: EnvironmentId.make("local"),
        label: "Local",
        pinned: false,
        isConnected: true,
        isPending: false,
        canReadDiagnostics: true,
        accessRequests: [],
        error: null,
        summary: null,
      },
    ];
    const merged = {
      ...mergeUsage([], USAGE_CONTRACT_VERSION),
      providers: PROVIDER_ORDER.map((provider) => ({
        provider,
        costUsd: 1,
        totalTokens: 10,
        sessions: 1,
        records: 1,
        costShare: 1 / PROVIDER_ORDER.length,
        tokenShare: 1 / PROVIDER_ORDER.length,
      })),
      totalTokens: 10 * PROVIDER_ORDER.length,
      costUsd: PROVIDER_ORDER.length,
    };
    vi.mocked(useUsage).mockImplementation((window) => ({
      environments,
      selectedEnvironments: environments,
      merged,
      shown: { environments, merged, window },
      isPending: false,
      isPartial: false,
      refresh: vi.fn(),
    }));
    await using _screen = await render(
      <RegistryContext.Provider value={appAtomRegistry}>
        <div data-slot="workspace-page" className="fixed inset-y-2 right-2 left-64" />
        <UsagePage />
      </RegistryContext.Provider>,
      { router: "/usage" },
    );
    const popup = page.getByRole("dialog", { name: "Usage" });
    await expect.element(popup).toBeVisible();
    const dialog = popup.element();
    const bounds = dialog.getBoundingClientRect();
    expect(bounds.left + bounds.width / 2).toBeCloseTo(window.innerWidth / 2);
    expect(bounds.top + bounds.height / 2).toBeCloseTo(window.innerHeight / 2);
    expect(bounds.width).toBeGreaterThan(1024);
    expect(bounds.width).toBeLessThanOrEqual(1088);
    expect(bounds.height).toBeCloseTo(960);
    await popup.getByText("Cost", { exact: true }).click();
    expect(dialog.getBoundingClientRect().height).toBeCloseTo(bounds.height);
    await page.viewport(800, 390);
    const short = dialog.getBoundingClientRect();
    expect(short.top).toBeGreaterThanOrEqual(24);
    expect(short.bottom).toBeLessThanOrEqual(366);
    const header = dialog.querySelector("header")!;
    const report = () => dialog.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
    const headerTop = header.getBoundingClientRect().top;
    const scroller = report();
    const lastProvider = popup
      .getByText(PROVIDER_PRESENTATION[PROVIDER_ORDER.at(-1)!].label, { exact: true })
      .first()
      .element();
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
    lastProvider.scrollIntoView({ block: "center" });
    expect(scroller.scrollTop).toBeGreaterThan(0);
    expect(lastProvider.getBoundingClientRect().bottom).toBeLessThanOrEqual(short.bottom);
    expect(header.getBoundingClientRect().top).toBeCloseTo(headerTop);
    await popup.getByText("Tokens", { exact: true }).first().click();
    expect(dialog.getBoundingClientRect().height).toBeCloseTo(short.height);
    await popup.getByText("Limits", { exact: true }).click();
    expect(dialog.getBoundingClientRect().height).toBeCloseTo(short.height);
    expect(report().scrollTop).toBe(0);
  });

  // regression: #59813. The lg inset (40px) is shorter than the Linux and macOS titlebar (52px).
  it("clears a 52px native titlebar at lg width", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1200, 900);
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    Object.defineProperty(navigator, "windowControlsOverlay", {
      configurable: true,
      value: {
        visible: true,
        getTitlebarAreaRect: () => new DOMRect(0, 0, 1087, 52),
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
    using _overlay = {
      [Symbol.dispose]: () => Reflect.deleteProperty(navigator, "windowControlsOverlay"),
    };
    await using _screen = await render(<AppRouteModal label="Settings">Settings</AppRouteModal>, {
      router: "/settings/general",
    });

    const dialog = page.getByRole("dialog", { name: "Settings" });
    await expect.element(dialog).toBeVisible();
    expect(dialog.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(52);
  });
});
