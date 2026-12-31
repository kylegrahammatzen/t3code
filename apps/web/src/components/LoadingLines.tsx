import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Skeleton } from "./ui/skeleton";

const WIDTHS = ["w-1/2", "w-2/5", "w-3/5", "w-1/3", "w-1/2", "w-2/5"];

/** Stands in for text that is still loading. Only screen readers get the words. */
export function LoadingLines({
  lines = 3,
  icons = false,
  className,
  children,
}: {
  readonly lines?: number;
  /** Each line starts with an icon, as in a file list. */
  readonly icons?: boolean;
  readonly className?: string;
  /** What is loading. */
  readonly children: ReactNode;
}) {
  return (
    <div role="status" className={cn("flex flex-col gap-3", className)}>
      <span className="sr-only">{children}</span>
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} aria-hidden className="flex items-center gap-2">
          {icons ? <Skeleton className="size-3.5 shrink-0" /> : null}
          <span className={WIDTHS[index % WIDTHS.length]}>
            <Skeleton className="h-3" />
          </span>
        </span>
      ))}
    </div>
  );
}
