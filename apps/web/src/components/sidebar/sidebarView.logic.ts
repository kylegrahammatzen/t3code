import { type Msg, msg } from "gt-react";

// Soft enough not to pass for a status: no green, amber or indigo.
export const MACHINE_COLORS = [
  { label: msg("Pink"), value: "#e58ca3" },
  { label: msg("Sky blue"), value: "#86bce0" },
  { label: msg("Peach"), value: "#e0a88a" },
  { label: msg("Lilac"), value: "#c0a6dc" },
  { label: msg("Turquoise"), value: "#76bdb8" },
  { label: msg("Gray"), value: "#c9c5bf" },
] as const;

/** Each machine's chosen color, or the first free one of the palette, in a stable order. */
export function resolveMachineColors(
  ids: ReadonlyArray<string>,
  chosen: Readonly<Record<string, string>>,
): ReadonlyMap<string, string> {
  const taken = new Set(ids.flatMap((id) => chosen[id] ?? []));
  const free = MACHINE_COLORS.map(({ value }) => value).filter((value) => !taken.has(value));
  const palette = free.length > 0 ? free : MACHINE_COLORS.map(({ value }) => value);
  let next = 0;
  return new Map(
    ids.toSorted().map((id) => [id, chosen[id] ?? palette[next++ % palette.length]!] as const),
  );
}

export function needsAnswer(thread: {
  readonly hasPendingApprovals: boolean;
  readonly hasPendingUserInput: boolean;
  readonly pendingSubagentRequest?: unknown;
}): boolean {
  return (
    thread.hasPendingApprovals ||
    thread.hasPendingUserInput ||
    thread.pendingSubagentRequest != null
  );
}

export type InboxSection = "needs-you" | "done" | "read";
export const INBOX_SECTIONS: ReadonlyArray<{
  readonly id: InboxSection;
  readonly title: string | Msg;
}> = [
  { id: "needs-you", title: msg({ context: "sidebar section" })`Needs you` },
  { id: "done", title: msg({ context: "sidebar section" })`Done` },
  { id: "read", title: msg({ context: "sidebar section" })`Already read` },
];

/** Sorts threads by urgency. A group stays whole, in the place of its most urgent thread. */
export function groupInbox<
  Thread extends { readonly group?: { readonly id: string } | null | undefined },
>(
  threads: ReadonlyArray<Thread>,
  sectionOf: (thread: Thread) => InboxSection,
): ReadonlyArray<{ readonly id: InboxSection; readonly threads: ReadonlyArray<Thread> }> {
  const rankOf = (thread: Thread) => INBOX_SECTIONS.findIndex(({ id }) => id === sectionOf(thread));
  const groupRanks = new Map<string, number>();
  for (const thread of threads) {
    if (!thread.group) continue;
    const rank = groupRanks.get(thread.group.id) ?? INBOX_SECTIONS.length;
    groupRanks.set(thread.group.id, Math.min(rankOf(thread), rank));
  }
  return INBOX_SECTIONS.map(({ id }, index) => ({
    id,
    threads: threads.filter(
      (thread) => (thread.group ? groupRanks.get(thread.group.id) : rankOf(thread)) === index,
    ),
  }));
}
