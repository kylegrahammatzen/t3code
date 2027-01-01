import { useId, type ReactNode } from "react";
import { cn } from "~/lib/utils";

/** Keep the reading beside its guide. Only the spacer shrinks if the plot gets narrow. */
export function UsageChartCursor({
  position,
  children,
}: {
  readonly position: number;
  readonly children: ReactNode;
}) {
  const before = position > 0.5;
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 z-10 flex items-center",
        before ? "flex-row-reverse rtl:flex-row" : "rtl:flex-row-reverse",
      )}
    >
      <span
        className="absolute inset-y-0 w-px bg-foreground/70"
        style={{ left: `clamp(0px, ${position * 100}%, 100% - 1px)` }}
      />
      <span style={{ width: `calc(${(before ? 1 - position : position) * 100}% + 0.5rem)` }} />
      {children ? (
        <div
          role="tooltip"
          className="max-w-full shrink-0 rounded-lg border border-border/80 bg-popover px-2 py-1 text-popover-foreground tabular-nums shadow-sm"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** Each series keeps the same stroke width at every card size. */
export function UsageChartLine({
  path,
  color,
  baseline,
  start,
  estimated = false,
}: {
  readonly path: string;
  readonly color: string;
  readonly baseline: number;
  readonly start: number;
  readonly estimated?: boolean;
}) {
  const gradient = useId();
  return (
    <g color={color} opacity={estimated ? 0.65 : 1}>
      <defs>
        <linearGradient
          id={gradient}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="0"
          x2="0"
          y2={baseline}
        >
          <stop offset="0" stopColor="currentColor" stopOpacity={0.22} />
          <stop offset="1" stopColor="currentColor" stopOpacity={0.02} />
        </linearGradient>
      </defs>
      <path d={`${path} V${baseline} H${start} Z`} fill={`url(#${gradient})`} />
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeDasharray={estimated ? "4 3" : undefined}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}
