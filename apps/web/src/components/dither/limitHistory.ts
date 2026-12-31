import type { ServerProviderUsageLimits } from "@t3tools/contracts/providerUsageLimits";
import { collectLimitAccounts, type LimitAccount } from "@t3tools/shared/usageLimits";
import * as Hash from "effect/Hash";
import { useSyncExternalStore } from "react";

import { getLocalStorageItem, setLocalStorageItem } from "~/hooks/useLocalStorage";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { environmentPresentations } from "~/state/presentation";
import { addLimitSample, StoredHistory, type LimitHistory } from "./limitSamples";

const STORAGE_KEY = "t3code:limit-history:v1";

const EMPTY: LimitHistory = {};

/** Account keys hold email addresses, so storage only sees a hash. */
export function limitHistoryKey(account: Pick<LimitAccount, "key">, windowId: string): string {
  return `${(Hash.string(account.key) >>> 0).toString(36)}:${windowId}`;
}

const listeners = new Set<() => void>();
let current: LimitHistory | null = null;

function readHistory(): LimitHistory {
  try {
    return getLocalStorageItem(STORAGE_KEY, StoredHistory) ?? EMPTY;
  } catch (error) {
    console.error("Could not read the limit history.", error);
    return EMPTY;
  }
}

const getSnapshot = () => (current ??= readHistory());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useLimitHistory(): LimitHistory {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

/** T3 Code only knows the current limits. This keeps a local record of them as they arrive. */
export function startLimitHistory(): () => void {
  const seen = new WeakSet<ServerProviderUsageLimits>();
  return appAtomRegistry.subscribe(
    environmentPresentations.presentationsWithProvidersAtom,
    (presentations) => {
      const reports = [...presentations.values()].flatMap(({ serverConfig }) => [
        ...(serverConfig?.providers ?? []).flatMap(({ usageLimits }) => usageLimits ?? []),
        ...(serverConfig?.usageLimitSources ?? []).flatMap(({ accounts }) =>
          accounts.map(({ usageLimits }) => usageLimits),
        ),
      ]);
      const fresh = reports.filter((limits) => !seen.has(limits));
      if (fresh.length === 0) return;
      for (const limits of fresh) seen.add(limits);

      const before = readHistory();
      let next = before;
      for (const account of collectLimitAccounts(presentations)) {
        const at = Date.parse(account.limits.checkedAt);
        if (!Number.isFinite(at)) continue;
        for (const window of account.limits.windows) {
          const resetsAt = Date.parse(window.resetsAt ?? "");
          next = addLimitSample(next, limitHistoryKey(account, window.id), {
            at,
            used: window.usedPercent,
            resetsAt: Number.isFinite(resetsAt) ? resetsAt : null,
          });
        }
      }
      if (next === before) return;
      current = next;
      try {
        setLocalStorageItem(STORAGE_KEY, next, StoredHistory);
      } catch (error) {
        console.error("Could not save the limit history.", error);
      }
      for (const listener of listeners) listener();
    },
    { immediate: true },
  );
}
