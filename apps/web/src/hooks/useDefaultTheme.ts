import {
  newestAgentSidebarRowLayout,
  sidebarRowLayoutEditedAt,
} from "@t3tools/client-runtime/thread-row-layout";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { localEnvironmentIdAtom } from "../state/primaryEnvironment";
import { environmentServerConfigsAtom, themeServerSettingsAtom } from "../state/server";
import { getClientSettings, persistClientSettingsUpdate } from "./useSettings";
import { setAppearanceMode } from "./useTheme";

const APPLIED_DEFAULT_APPEARANCE_STORAGE_PREFIX = "t3code:default-appearance-applied:v1:";

/** Include set time so reasserting the same theme still applies. */
export function defaultThemeGeneration(theme: string, setAt: string): string {
  return setAt.length > 0 ? `${theme}@${setAt}` : theme;
}

export function defaultThemeToApply(input: {
  readonly environmentId: string | null;
  readonly defaultTheme: string;
  readonly defaultThemeSetAt: string;
  readonly appliedGeneration: string | null;
  readonly resolves: boolean;
}): string | null {
  // Empty with a set time means the stock theme was set; with none, no theme was.
  if (input.environmentId === null) return null;
  if (input.defaultTheme.length === 0 && input.defaultThemeSetAt.length === 0) return null;
  const generation = defaultThemeGeneration(input.defaultTheme, input.defaultThemeSetAt);
  if (input.appliedGeneration === generation) return null;
  // The setting and the palette it names arrive independently, so an id that
  // does not resolve yet is not a failure -- adoption re-checks when the
  // published set changes.
  if (!input.resolves) return null;
  return generation;
}

function readAppliedGeneration(storageKey: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function writeAppliedGeneration(storageKey: string, generation: string): void {
  try {
    window.localStorage.setItem(storageKey, generation);
  } catch {
    // Applied again on the next launch.
  }
}

/** The environment's mode applies once per set, then local choices win. */
function adoptDefaultAppearance(): void {
  if (typeof window === "undefined") return;
  const environmentId = appAtomRegistry.get(localEnvironmentIdAtom);
  const { defaultAppearance, defaultAppearanceSetAt } =
    appAtomRegistry.get(themeServerSettingsAtom);
  const storageKey = `${APPLIED_DEFAULT_APPEARANCE_STORAGE_PREFIX}${environmentId}`;
  const generation = defaultThemeToApply({
    environmentId,
    defaultTheme: defaultAppearance,
    defaultThemeSetAt: defaultAppearanceSetAt,
    appliedGeneration: readAppliedGeneration(storageKey),
    resolves: true,
  });
  if (generation === null || defaultAppearance === "") return;
  if (setAppearanceMode(defaultAppearance)) writeAppliedGeneration(storageKey, generation);
}

// The newest set queued, so repeated config pushes do not queue it again while it saves.
let pendingSidebarRowLayoutSetAt = "";

/**
 * Like the theme, an agent's sidebar row layout applies once per set, then local edits win. Read
 * from every connected server, so hosted web, which has no local environment, adopts it too.
 */
function adoptAgentSidebarRowLayout(): void {
  const newest = newestAgentSidebarRowLayout(
    appAtomRegistry.get(environmentServerConfigsAtom).values(),
    getClientSettings().sidebarRowLayoutSetAt,
  );
  if (newest === null || newest.setAt <= pendingSidebarRowLayoutSetAt) return;
  pendingSidebarRowLayoutSetAt = newest.setAt;
  // Compared again once queued, so a local edit saved meanwhile still wins.
  void persistClientSettingsUpdate((settings) =>
    settings.sidebarRowLayoutSetAt >= newest.setAt
      ? settings
      : { ...settings, sidebarRowLayout: newest.layout, sidebarRowLayoutSetAt: newest.setAt },
  ).catch(() => {
    // Retried on the next config change or launch.
    if (pendingSidebarRowLayoutSetAt === newest.setAt) pendingSidebarRowLayoutSetAt = "";
  });
}

/** The time to store with a layout edited or reset in this client's Settings. */
export function localSidebarRowLayoutSetAt(): string {
  return sidebarRowLayoutEditedAt(
    getClientSettings().sidebarRowLayoutSetAt,
    new Date().toISOString(),
  );
}

/**
 * Applies the environment's light or dark mode and sidebar rows once per set. Its default theme is
 * left alone: those themes are drawn for the stock layout, and would recolor Graphite without
 * anyone picking them here.
 */
export function startDefaultThemeAdoption(): () => void {
  const unsubscribes = [
    appAtomRegistry.subscribe(localEnvironmentIdAtom, adoptDefaultAppearance),
    appAtomRegistry.subscribe(themeServerSettingsAtom, adoptDefaultAppearance),
    appAtomRegistry.subscribe(environmentServerConfigsAtom, adoptAgentSidebarRowLayout),
  ];
  adoptDefaultAppearance();
  adoptAgentSidebarRowLayout();
  return () => {
    for (const unsubscribe of unsubscribes) unsubscribe();
  };
}
