import { redirect, useLocation } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../test/render";
import { useCommitOnBlur } from "../hooks/useCommitOnBlur";
import { AppRouteModal } from "./AppRouteModal";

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

  it("centers Usage over the whole window and sizes it to the report", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1280, 920);
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    await using _screen = await render(
      <>
        <div data-slot="workspace-page" className="fixed inset-y-2 right-2 left-64" />
        <AppRouteModal label="Usage" compact>
          <div className="h-80 shrink-0">Usage</div>
        </AppRouteModal>
      </>,
      { router: "/usage" },
    );
    const popup = page.getByRole("dialog", { name: "Usage" });
    await expect.element(popup).toBeVisible();
    const bounds = popup.element().getBoundingClientRect();
    expect(bounds.left + bounds.width / 2).toBeCloseTo(window.innerWidth / 2);
    expect(bounds.top + bounds.height / 2).toBeCloseTo(window.innerHeight / 2);
    expect(bounds.width).toBeGreaterThan(1024);
    expect(bounds.width).toBeLessThanOrEqual(1088);
    expect(bounds.height).toBeLessThan(330);
    expect(bounds.height).toBeGreaterThan(310);
    await page.viewport(900, 350);
    const short = popup.element().getBoundingClientRect();
    expect(short.top).toBeGreaterThanOrEqual(24);
    expect(short.bottom).toBeLessThanOrEqual(326);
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
