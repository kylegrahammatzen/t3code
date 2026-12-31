import { useAtomValue } from "@effect/atom-react";
import type { UsageProviderKind } from "@t3tools/contracts/usage";
import {
  enumerateDays,
  formatDayShort,
  formatTokens,
  makeWindow,
} from "@t3tools/shared/usageFormat";
import {
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";
import type { DailyTotals } from "@t3tools/shared/usageMerge";
import { Link } from "@tanstack/react-router";
import { useGT, useLocale } from "gt-react";
import { type ReactNode, useState } from "react";

import { useNowMinute } from "~/hooks/useNowMinute";
import { useClientSettings } from "~/hooks/useSettings";
import { observeResize } from "~/lib/observeResize";
import { environmentPresentations } from "~/state/presentation";
import { useUsage } from "~/state/usage";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { barColor } from "../usage/UsageLimits";
import {
  readUsagePagePreferences,
  saveUsagePagePreferences,
  type UsagePagePreferences,
} from "../usage/usagePagePreferences";
import { buildChart, UsageAreas } from "../usage/UsageProviderChart";
import { PROVIDER_PRESENTATION, providersWithUsage } from "../usage/usageProviders";
import { ActivityHeatmap } from "./ActivityHeatmap";
import { useHomeChartsShown } from "./homeChartsPreference";
import { chartedLimitWindow, LimitForecastChart } from "./LimitForecastChart";

const ACTIVITY_DAYS = 18 * 7;
const TOKEN_DAYS = 30;
/** New-thread pages open often, and reading usage scans transcripts, so an older scan will do. */
const MAX_STALE_MS = 30 * 60_000;
const NONE_LOADING: ReadonlySet<UsageProviderKind> = new Set();

function HomeCard({
  title,
  icon,
  value,
  metric,
  children,
}: {
  readonly title: string;
  readonly icon?: ReactNode;
  readonly value: string;
  /** The Usage page view the card opens. */
  readonly metric: UsagePagePreferences["metric"];
  readonly children: ReactNode;
}) {
  return (
    <Link
      to="/usage"
      onClick={() => saveUsagePagePreferences({ ...readUsagePagePreferences(), metric })}
      className="pointer-events-auto flex min-w-0 flex-col gap-1.5 rounded-xl bg-card p-3 outline-none transition-colors only:col-span-full hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <span className="flex items-center gap-1.5 text-xs">
        {icon}
        <span className="truncate font-medium text-foreground">{title}</span>
        <span className="ms-auto shrink-0 text-muted-foreground tabular-nums">{value}</span>
      </span>
      {children}
    </Link>
  );
}

function ChartRows({ space }: { readonly space: Exclude<ChartSpace, "none"> }) {
  const now = Date.parse(`${useNowMinute()}:00Z`);
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const gt = useGT();
  const limits = collectLimitPools(collectLimitAccounts(presentations), now).flatMap((pool) => {
    const window = chartedLimitWindow(displayLimitWindows(pool));
    return window ? [{ driver: pool.driver, window }] : [];
  });
  const limitCards = limits.slice(0, 2).map(({ driver, window }) => {
    const label = providerClients.get(driver)?.label ?? String(driver);
    const percent = usageLimitDisplayPercent(window.remainingPercent, showUsed);
    return (
      <HomeCard
        key={driver}
        title={label}
        icon={
          <ProviderInstanceIcon
            driverKind={driver}
            displayName={label}
            className="size-4"
            iconClassName="size-3.5 text-foreground/80"
          />
        }
        value={showUsed ? gt`${{ used: percent }}% used` : gt`${{ remaining: percent }}% left`}
        metric="limits"
      >
        <LimitForecastChart pool={window} color={barColor(driver)} now={now} compact />
      </HomeCard>
    );
  });
  return (
    <>
      {limitCards.length > 0 ? <div className="grid grid-cols-2 gap-2">{limitCards}</div> : null}
      {space === "both" || (space === "activity" && limitCards.length === 0) ? (
        <UsageCards />
      ) : null}
    </>
  );
}

function TokensCard({
  days,
  daily,
}: {
  readonly days: readonly string[];
  readonly daily: readonly DailyTotals[];
}) {
  const gt = useGT();
  const locale = useLocale();
  const byDay = new Map(daily.map((totals) => [totals.day, totals]));
  const tokensOf = (provider: UsageProviderKind) =>
    days.reduce(
      (sum, day) => sum + (byDay.get(day)?.byProvider.get(provider)?.totalTokens ?? 0),
      0,
    );
  const totals = Object.keys(PROVIDER_PRESENTATION).map((kind) => {
    const provider = kind as UsageProviderKind;
    return { provider, costUsd: 0, totalTokens: tokensOf(provider) };
  });
  const providers = providersWithUsage(totals);
  const { series } = buildChart(days, byDay, "tokens", providers, NONE_LOADING);
  const total = totals.reduce((sum, { totalTokens }) => sum + totalTokens, 0);
  const [first = "", last = ""] = [days[0], days.at(-1)];
  return (
    <HomeCard
      title={gt`Tokens, last ${{ days: days.length }} days`}
      value={formatTokens(total, locale)}
      metric="tokens"
    >
      <span className="flex gap-3 overflow-hidden text-xs text-muted-foreground tabular-nums">
        {series.slice(0, 3).map(({ provider, total: tokens }) => (
          <span key={provider} className="flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden
              className="size-1.5 shrink-0"
              style={{ backgroundColor: PROVIDER_PRESENTATION[provider].color }}
            />
            <span className="truncate">
              {PROVIDER_PRESENTATION[provider].label} {formatTokens(tokens, locale)}
            </span>
          </span>
        ))}
      </span>
      <span className="relative block min-h-16 flex-1 overflow-hidden border-b border-border/50">
        <UsageAreas series={series} />
      </span>
      <span
        aria-hidden
        className="flex h-3.5 justify-between text-3xs text-muted-foreground tabular-nums"
      >
        <span>{formatDayShort(first, locale)}</span>
        <span>{formatDayShort(last, locale)}</span>
      </span>
    </HomeCard>
  );
}

function UsageCards() {
  // One identity for the page's life: the usage hook compares windows by reference.
  const [window] = useState(() => ({ ...makeWindow(ACTIVITY_DAYS), maxStaleMs: MAX_STALE_MS }));
  const { merged } = useUsage(window);
  const gt = useGT();
  if (merged.totalTokens === 0) return null;
  const days = enumerateDays(window.sinceDay, window.untilDay);
  return (
    <div className="grid grid-cols-2 gap-2">
      <HomeCard title={gt`Activity`} value="" metric="tokens">
        <ActivityHeatmap days={days} daily={merged.daily} />
      </HomeCard>
      <TokensCard days={days.slice(-TOKEN_DAYS)} daily={merged.daily} />
    </div>
  );
}

type ChartSpace = "none" | "limits" | "activity" | "both";

// Measure the space left by the actual composer, including the terminal and caption insets.
// A hidden activity row must not launch a transcript scan.
function chartSpace(widthRem: number, heightRem: number): ChartSpace {
  if (widthRem < 32 || heightRem < 8.5) return "none";
  if (heightRem >= 21.25) return "both";
  return heightRem >= 12.25 ? "activity" : "limits";
}

/** Limits and activity at a glance under the new-thread composer. */
export function HomeCharts() {
  const [shown] = useHomeChartsShown();
  const [space, setSpace] = useState<ChartSpace>("none");
  const measure = (element: HTMLElement | null) => {
    if (!element) return;
    return observeResize(element, ([entry]) => {
      if (!entry) return;
      const rem = parseFloat(getComputedStyle(element.ownerDocument.documentElement).fontSize);
      setSpace(chartSpace(entry.contentRect.width / rem, entry.contentRect.height / rem));
    });
  };
  const gt = useGT();
  if (!shown) return null;
  return (
    <div className="chat-composer-lane flex min-h-0 w-full flex-1 pt-1 pb-2">
      <section
        ref={measure}
        aria-label={gt`Usage charts`}
        className="mx-auto flex min-w-0 flex-1 flex-col gap-2 max-w-(--chat-content-max-width) px-(--composer-tray-inset)"
      >
        {space !== "none" ? <ChartRows space={space} /> : null}
      </section>
    </div>
  );
}
