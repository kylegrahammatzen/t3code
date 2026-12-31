import type { LimitPoolWindow } from "@t3tools/shared/usageLimits";
import { poolWeights, usageLimitDisplayPercent } from "@t3tools/shared/usageLimits";
import { useGT, useLocale } from "gt-react";
import { useState } from "react";

import { useClientSettings, usePrimarySettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { formatDateTimeTimestamp, formatShortTimestamp } from "~/timestampFormat";
import { DitherCanvas } from "./DitherCanvas";
import { ditherArea, type DitherGrid } from "./ditherRaster";
import { forecastLimit } from "./limitForecast";
import { limitHistoryKey, useLimitHistory } from "./limitHistory";
import { limitSamples } from "./limitSamples";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Labels closer together than this share of the chart would print on each other. */
const LABEL_SHARE = 0.12;

/** The limit worth charting: a session is over before a trend shows. */
export function chartedLimitWindow(
  windows: readonly LimitPoolWindow[],
): LimitPoolWindow | undefined {
  const lasting = windows.filter(({ members }) =>
    members.some(({ window }) => (window.windowDurationMins ?? 0) * MINUTE >= DAY),
  );
  return lasting.find(({ kind }) => kind === "weekly") ?? lasting[0];
}

function dayMarks(from: number, to: number, long: boolean, locale: string) {
  const format = new Intl.DateTimeFormat(
    locale,
    long ? { month: "short", day: "numeric" } : { weekday: "short" },
  );
  const marks: { readonly at: number; readonly label: string; readonly labelAt: number }[] = [];
  const day = new Date(from);
  day.setHours(24, 0, 0, 0);
  while (day.getTime() < to) {
    const at = day.getTime();
    marks.push({ at, label: format.format(day), labelAt: long ? at : at + DAY / 2 });
    day.setDate(day.getDate() + (long ? 5 : 1));
  }
  return marks;
}

/** A limit's last days as recorded, and its next ones at the current pace. */
export function LimitForecastChart({
  pool,
  color,
  now,
  compact = false,
}: {
  readonly pool: LimitPoolWindow;
  readonly color: string;
  readonly now: number;
  /** Leaves out the outlook line, for a card that has its own heading. */
  readonly compact?: boolean;
}) {
  const history = useLimitHistory();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const [hoverPosition, setHoverPosition] = useState<number | null>(null);
  const locale = useLocale();
  const gt = useGT();

  const weights = poolWeights(pool.members, pool.kind);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const members = pool.members.map(({ account, window }, index) => {
    const resetsAt = Date.parse(window.resetsAt ?? "");
    return {
      share: (weights[index] ?? 0) / totalWeight,
      used: window.usedPercent,
      resetsAt: Number.isFinite(resetsAt) ? resetsAt : null,
      durationMs: window.windowDurationMins ? window.windowDurationMins * MINUTE : null,
      samples: limitSamples(history, limitHistoryKey(account, window.id)),
    };
  });
  const span = Math.min(31 * DAY, Math.max(...members.map(({ durationMs }) => durationMs ?? 0)));
  const from = now - span / 2;
  const to = now + span / 2;
  // Past a week or so, a weekday no longer says which day.
  const long = to - from > 10 * DAY;
  const marks = dayMarks(from, to, long, locale);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const forecast = forecastLimit(members, now);
  const place = (at: number) => `${((at - from) / (to - from)) * 100}%`;
  const time = (at: number) => {
    const iso = new Date(at).toISOString();
    return long
      ? formatDateTimeTimestamp(iso, timestampFormat)
      : `${weekday.format(at)} ${formatShortTimestamp(iso, timestampFormat)}`;
  };

  const draw = (grid: DitherGrid) =>
    ditherArea(grid, (position) => {
      const reading = forecast.readingAt(from + position * (to - from));
      if (!reading) return null;
      return {
        level: (showUsed ? reading.used : 100 - reading.used) / 100,
        color: reading.estimated ? 1 : 0,
        estimated: reading.estimated,
      };
    });

  const resets = forecast.resetsUntil(to);
  const labelledResets: number[] = [];
  for (const at of resets) {
    if (at - (labelledResets.at(-1) ?? now) >= (to - from) * LABEL_SHARE) labelledResets.push(at);
  }
  const { spentAt } = forecast;
  const outlook = !forecast.hasPace
    ? gt`Too early in this window to tell the pace`
    : spentAt === null
      ? gt`Lasts until the reset at this pace`
      : spentAt === now
        ? gt`Used up until the reset`
        : gt`Runs out ${{ time: time(spentAt) }} at this pace`;

  const hoverAt =
    hoverPosition === null
      ? null
      : Math.round((from + hoverPosition * (to - from)) / MINUTE) * MINUTE;
  const hovered = hoverAt === null ? null : forecast.readingAt(hoverAt);
  const hoveredPercent =
    hovered === null ? 0 : usageLimitDisplayPercent(Math.round(100 - hovered.used), showUsed);
  const hoveredValue = showUsed
    ? gt`${{ used: hoveredPercent }}% used`
    : gt`${{ remaining: hoveredPercent }}% left`;
  const hoverText =
    hoverAt === null || hovered === null
      ? null
      : [time(hoverAt), hoveredValue, hovered.estimated ? gt`estimate` : null]
          .filter((part) => part !== null)
          .join(" · ");

  return (
    <div className="flex min-w-0 flex-col gap-1">
      {compact ? null : (
        <div className="flex min-h-4 justify-between gap-3 text-xs text-muted-foreground tabular-nums">
          <span>{outlook}</span>
          <span aria-hidden>{hoverText}</span>
        </div>
      )}
      <div
        role="img"
        aria-label={`${pool.label}: ${outlook}`}
        className="relative"
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (bounds.width === 0) return;
          setHoverPosition(Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)));
        }}
        onPointerLeave={() => setHoverPosition(null)}
      >
        <div className="relative h-4 text-3xs text-muted-foreground tabular-nums">
          {compact && hoverText ? (
            <span className="absolute inset-x-0 truncate text-center">{hoverText}</span>
          ) : (
            <>
              <span className="absolute left-1/2 -translate-x-1/2">{gt`Now`}</span>
              {labelledResets.map((at) => (
                <span
                  key={at}
                  className="absolute -translate-x-1/2"
                  style={{ left: `clamp(1.125rem, ${place(at)}, calc(100% - 1.125rem))` }}
                >
                  {gt({ context: "marks when a usage limit starts over, on a chart" })`Resets`}
                </span>
              ))}
            </>
          )}
        </div>
        <div
          className={cn(
            "relative overflow-hidden border-y border-border/50",
            compact ? "h-14" : "h-28",
          )}
        >
          {marks.map(({ at }) => (
            <span
              key={at}
              className="absolute inset-y-0 w-px bg-border/50"
              style={{ left: place(at) }}
            />
          ))}
          <DitherCanvas
            colors={[color, `color-mix(in oklab, ${color} 45%, transparent)`]}
            draw={draw}
          />
          <span className="absolute inset-y-0 left-1/2 w-px bg-foreground/50" />
          {resets.map((at) => (
            <span
              key={at}
              className="absolute inset-y-0 border-s border-dashed border-foreground/40"
              style={{ left: place(at) }}
            />
          ))}
          {hoverPosition === null ? null : (
            <span
              className="absolute inset-y-0 w-px bg-muted-foreground"
              style={{ left: `${hoverPosition * 100}%` }}
            />
          )}
        </div>
        <div className="relative mt-1 h-3.5 overflow-hidden text-3xs text-muted-foreground">
          {marks.map(({ at, label, labelAt }) =>
            labelAt < to ? (
              <span key={at} className="absolute -translate-x-1/2" style={{ left: place(labelAt) }}>
                {label}
              </span>
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}
