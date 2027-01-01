import type { LimitPoolWindow } from "@t3tools/shared/usageLimits";
import { poolWeights, usageLimitDisplayPercent } from "@t3tools/shared/usageLimits";
import { useGT, useLocale } from "gt-react";
import { useState } from "react";

import { useClientSettings, usePrimarySettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { formatDateTimeTimestamp, formatShortTimestamp } from "~/timestampFormat";
import { UsageChartCursor, UsageChartLine } from "../usage/UsageChart";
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

function timeMarks(from: number, to: number, format: (at: number) => string) {
  // Use whole clock intervals and leave room for the labels at either edge.
  const span = to - from;
  const minutes = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 720];
  const step = (minutes.find((n) => n * MINUTE >= span / 4) ?? 720) * MINUTE;
  const marks = [];
  for (let at = Math.ceil((from + span / 9) / step) * step; at < to - span / 9; at += step) {
    marks.push({ at, labelAt: at, label: format(at) });
  }
  return marks;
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

/** Split the line where recorded history gives way to an estimate. */
function forecastLines(
  forecast: ReturnType<typeof forecastLimit>,
  from: number,
  to: number,
  showUsed: boolean,
) {
  const lines: { start: number; path: string; estimated: boolean }[] = [];
  let previous: string | undefined;
  for (let x = 0; x <= 320; x++) {
    const reading = forecast.readingAt(from + (x / 320) * (to - from));
    if (!reading) {
      previous = undefined;
      continue;
    }
    const point = `${x} ${(showUsed ? 100 - reading.used : reading.used).toFixed(2)}`;
    const line = lines.at(-1);
    if (!previous) {
      previous = point;
      continue;
    }
    if (line?.estimated === reading.estimated) {
      line.path += `L${point}`;
    } else {
      lines.push({
        start: x - 1,
        path: `M${previous}L${point}`,
        estimated: reading.estimated,
      });
    }
    previous = point;
  }
  return lines;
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
  const forecast = forecastLimit(members, now);
  // Early in the window only a few hours may be known. Use that history until
  // the pool has a pace, and never draw a projection where it has no reading.
  const from = Math.max(forecast.historyStart, now - (forecast.hasPace ? span / 2 : span));
  const to = forecast.hasPace ? now + span / 2 : now;
  const long = to - from > 10 * DAY;
  const marks =
    to - from < 2 * DAY
      ? timeMarks(from, to, (at) =>
          formatShortTimestamp(new Date(at).toISOString(), timestampFormat),
        )
      : dayMarks(from, to, long, locale);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const positionOf = (at: number) => (at - from) / (to - from);
  const place = (at: number) => `${positionOf(at) * 100}%`;
  const time = (at: number) => {
    const iso = new Date(at).toISOString();
    return long
      ? formatDateTimeTimestamp(iso, timestampFormat)
      : `${weekday.format(at)} ${formatShortTimestamp(iso, timestampFormat)}`;
  };

  const lines = forecastLines(forecast, from, to, showUsed);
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

  if (to - from < MINUTE) {
    return (
      <div className={cn("flex items-center text-xs text-muted-foreground", compact && "h-22")}>
        {outlook}
      </div>
    );
  }
  const hoverAt = hoverPosition === null ? null : from + hoverPosition * (to - from);
  const hovered = hoverAt === null ? null : forecast.readingAt(hoverAt);
  const hoveredPercent =
    hovered === null ? 0 : usageLimitDisplayPercent(Math.round(100 - hovered.used), showUsed);
  const hoveredValue = showUsed
    ? gt`${{ used: hoveredPercent }}% used`
    : gt`${{ remaining: hoveredPercent }}% left`;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div
        role="img"
        aria-label={`${pool.label}: ${outlook}`}
        className="relative"
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (bounds.width === 0) return;
          const x = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
          // Reuse a nearby guide, including its exact timestamp at a reset.
          const guide = [now, ...resets, ...marks.map(({ at }) => at)].find(
            (at) => Math.abs(positionOf(at) - x) * bounds.width <= 4,
          );
          setHoverPosition(guide === undefined ? x : positionOf(guide));
        }}
        onPointerLeave={() => setHoverPosition(null)}
        onPointerCancel={() => setHoverPosition(null)}
      >
        <div
          className={cn(
            "relative h-4 text-muted-foreground tabular-nums",
            compact ? "text-3xs" : "text-2xs",
          )}
        >
          <span
            className="absolute -translate-x-1/2"
            style={{ left: `clamp(0.75rem, ${place(now)}, calc(100% - 0.75rem))` }}
          >
            {gt`Now`}
          </span>
          {labelledResets.map((at) => (
            <span
              key={at}
              className="absolute -translate-x-1/2"
              style={{ left: `clamp(1.125rem, ${place(at)}, calc(100% - 1.125rem))` }}
            >
              {gt({ context: "marks when a usage limit starts over, on a chart" })`Resets`}
            </span>
          ))}
        </div>
        <div className={cn("relative border-y border-border/50", compact ? "h-14" : "h-36")}>
          {marks.map(({ at }) => (
            <span
              key={at}
              className="absolute inset-y-0 w-px bg-border/50"
              style={{ left: place(at) }}
            />
          ))}
          <svg
            className="absolute inset-0 size-full overflow-visible"
            viewBox="0 0 320 100"
            preserveAspectRatio="none"
            aria-hidden
          >
            {lines.map((line) => (
              <UsageChartLine key={line.start} {...line} color={color} baseline={100} />
            ))}
          </svg>
          <span
            className="absolute inset-y-0 w-px bg-foreground/40"
            style={{ left: `min(${place(now)}, 100% - 1px)` }}
          />
          {resets.map((at) => (
            <span
              key={at}
              className="absolute inset-y-0 border-s border-dashed border-foreground/40"
              style={{ left: place(at) }}
            />
          ))}
          {hoverPosition === null ? null : (
            <UsageChartCursor position={hoverPosition}>
              {hoverAt !== null && hovered ? (
                <span
                  className={cn(
                    "flex flex-col",
                    compact ? "text-3xs leading-3.5" : "text-xs leading-4",
                  )}
                >
                  <span className="text-muted-foreground">{time(hoverAt)}</span>
                  <span className="font-semibold">{hoveredValue}</span>
                  {hovered.estimated ? (
                    <span className="text-muted-foreground">{gt`estimate`}</span>
                  ) : null}
                </span>
              ) : null}
            </UsageChartCursor>
          )}
        </div>
        <div
          className={cn(
            "relative mt-1 overflow-hidden text-muted-foreground",
            compact ? "h-3.5 text-3xs" : "h-4 text-2xs",
          )}
        >
          {marks.map(({ at, label, labelAt }) =>
            positionOf(labelAt) > 0.045 && positionOf(labelAt) < 0.955 ? (
              <span key={at} className="absolute -translate-x-1/2" style={{ left: place(labelAt) }}>
                {label}
              </span>
            ) : null,
          )}
        </div>
      </div>
      {compact ? null : <p className="mt-1 text-xs text-muted-foreground">{outlook}</p>}
    </div>
  );
}
