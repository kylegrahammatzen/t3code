import { formatDayShort, formatTokens } from "@t3tools/shared/usageFormat";
import type { DailyTotals } from "@t3tools/shared/usageMerge";
import { useGT, useLocale } from "gt-react";
import { useState } from "react";

import { DitherCanvas } from "./DitherCanvas";
import { ditherRect, type DitherGrid } from "./ditherRaster";

const WEEKDAYS = 7;
const DAY_CELLS = 6;
const PITCH = 8;
/** Four strengths, so a day reads at a glance and its dots still tile inside six cells. */
const DENSITIES = [0.3, 0.5, 0.75, 1];
const COLORS = ["var(--ring)", "color-mix(in oklab, var(--muted-foreground) 30%, transparent)"];

/** Busy days are far busier than quiet ones, so strength goes by rank, not by amount. */
function activityLevels(values: readonly number[]): readonly (number | null)[] {
  const active = values.filter((value) => value > 0).toSorted((left, right) => left - right);
  return values.map((value) => {
    if (value <= 0) return null;
    const rank = active.findIndex((other) => other >= value) / active.length;
    return Math.min(DENSITIES.length - 1, Math.floor(rank * DENSITIES.length));
  });
}

export function ActivityHeatmap({
  days,
  daily,
}: {
  /** Consecutive days as YYYY-MM-DD, ending today. */
  readonly days: readonly string[];
  readonly daily: readonly DailyTotals[];
}) {
  const gt = useGT();
  const locale = useLocale();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const tokens = new Map(daily.map(({ day, totalTokens }) => [day, totalTokens]));
  const values = days.map((day) => tokens.get(day) ?? 0);
  const levels = activityLevels(values);
  const lead = new Date(`${days[0]}T00:00:00`).getDay();
  const weeks = Math.ceil((lead + days.length) / WEEKDAYS);
  const grid = { columns: weeks * PITCH - 2, rows: WEEKDAYS * PITCH - 2 };

  const draw = (raster: DitherGrid) => {
    levels.forEach((level, index) => {
      const slot = lead + index;
      const day = {
        column: Math.floor(slot / WEEKDAYS) * PITCH,
        row: (slot % WEEKDAYS) * PITCH,
        columns: DAY_CELLS,
        rows: DAY_CELLS,
      };
      if (level === null) ditherRect(raster, day, 1, 0.2);
      else ditherRect(raster, day, 0, DENSITIES[level] ?? 1);
    });
  };

  const months: { readonly week: number; readonly label: string }[] = [];
  const monthFormat = new Intl.DateTimeFormat(locale, { month: "short" });
  days.forEach((day, index) => {
    const week = Math.floor((lead + index) / WEEKDAYS);
    // The last two weeks have no room for a label.
    if (day.endsWith("-01") && week < weeks - 2) {
      months.push({ week, label: monthFormat.format(new Date(`${day}T00:00:00`)) });
    }
  });

  const total = values.reduce((sum, value) => sum + value, 0);
  const active = values.filter((value) => value > 0).length;
  const hoveredDay = hoverIndex === null ? undefined : days[hoverIndex];
  const summary = gt`${{ tokens: formatTokens(total, locale) }} tokens over ${{ active }} active days`;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="truncate text-xs text-muted-foreground tabular-nums">
        {hoveredDay === undefined || hoverIndex === null
          ? summary
          : gt`${{ day: formatDayShort(hoveredDay, locale) }}: ${{ tokens: formatTokens(values[hoverIndex] ?? 0, locale) }} tokens`}
      </div>
      <div className="w-fit max-w-full overflow-hidden">
        <div
          role="img"
          aria-label={summary}
          onPointerMove={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            const week = Math.floor(((event.clientX - bounds.left) / bounds.width) * weeks);
            const weekday = Math.floor(((event.clientY - bounds.top) / bounds.height) * WEEKDAYS);
            const index = week * WEEKDAYS + weekday - lead;
            setHoverIndex(index >= 0 && index < days.length ? index : null);
          }}
          onPointerLeave={() => setHoverIndex(null)}
        >
          <DitherCanvas colors={COLORS} draw={draw} grid={grid} className="block" />
        </div>
        <div className="relative mt-1.5 h-3.5 text-3xs text-muted-foreground">
          {months.map(({ week, label }) => (
            <span key={week} className="absolute" style={{ left: `${(week / weeks) * 100}%` }}>
              {label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
