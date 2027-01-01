import { describe, expect, it, vi } from "vite-plus/test";

class FakeMediaQueryList extends EventTarget {
  constructor(public matches: boolean) {
    super();
  }
  media = "(prefers-color-scheme: dark)";
  flip(matches: boolean) {
    this.matches = matches;
    this.dispatchEvent(new Event("change"));
  }
}

const realMatchMedia = window.matchMedia;
let themeModule: typeof import("./useTheme") | undefined;

async function loadThemeModuleWithSystemDark(
  systemDark: boolean,
  storage: Record<string, string> = {},
) {
  localStorage.clear();
  for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
  document.documentElement.classList.remove("dark");
  const mq = new FakeMediaQueryList(systemDark);
  window.matchMedia = ((query: string) =>
    query === mq.media ? mq : realMatchMedia.call(window, query)) as typeof window.matchMedia;
  // Chromium caches ES modules across tests. Re-read the new storage and media
  // state on subsequent runs, before the first subscriber attaches.
  if (themeModule) themeModule.refreshTheme();
  else themeModule = await import("./useTheme");
  return {
    mq,
    theme: themeModule,
    [Symbol.dispose]: () => {
      window.matchMedia = realMatchMedia;
      localStorage.clear();
    },
  };
}

describe("system appearance before the first subscriber", () => {
  it("keeps the bundled palette and its mix intact when choosing a frontend theme", async () => {
    const mix = JSON.stringify({ dark: "iris" });
    using system = await loadThemeModuleWithSystemDark(false, {
      "t3code:theme": "dark",
      "t3code:theme-halves:v1": mix,
    });
    const { theme } = system;
    expect(theme.getThemeSnapshot()).toMatchObject({
      theme: "graphite",
      resolvedTheme: "dark",
      themeHalves: null,
    });
    expect(document.documentElement.dataset.themeId).toBe("graphite");
    expect(theme.setTheme("ocean")).toBe(true);
    expect(theme.readThemePreference()).toBe("ocean");
    expect(localStorage.getItem("t3code:theme")).toBe("dark");
    expect(localStorage.getItem("t3code:theme-halves:v1")).toBe(mix);
  });

  it.each([
    { from: true, to: false, appearance: "light" },
    { from: false, to: true, appearance: "dark" },
  ] as const)(
    "a change before the first subscription is applied once it subscribes ($appearance)",
    async ({ from, to, appearance }) => {
      using system = await loadThemeModuleWithSystemDark(from);
      const { mq, theme } = system;
      expect(document.documentElement.classList.contains("dark")).toBe(from);

      mq.flip(to);
      const unsubscribe = theme.subscribeRenderedAppearance(() => {});

      expect(document.documentElement.classList.contains("dark")).toBe(to);
      expect(theme.getRenderedAppearance()).toBe(appearance);
      unsubscribe();
    },
  );

  it("tells a listener that read the appearance before subscribing about the change", async () => {
    using system = await loadThemeModuleWithSystemDark(true);
    const { mq, theme } = system;
    expect(theme.getRenderedAppearance()).toBe("dark");

    mq.flip(false);
    const seen = theme.getRenderedAppearance();
    const listener = vi.fn();
    const unsubscribe = theme.subscribeRenderedAppearance(listener);

    expect(seen).toBe("dark");
    expect(theme.getRenderedAppearance()).toBe("light");
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });
});
