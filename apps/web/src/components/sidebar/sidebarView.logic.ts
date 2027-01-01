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

export type InboxSection = "needs-you" | "done" | "running" | "read";
export const INBOX_SECTIONS: ReadonlyArray<{
  readonly id: InboxSection;
  readonly title: string | Msg;
}> = [
  { id: "needs-you", title: msg({ context: "sidebar section" })`Needs you` },
  { id: "done", title: msg({ context: "sidebar section" })`Done` },
  { id: "running", title: msg({ context: "sidebar section" })`Running` },
  { id: "read", title: msg({ context: "sidebar section" })`Recent` },
];

/** Sorts threads by urgency. A group stays whole, in the place of its most urgent thread. */
export function groupInbox<
  Thread extends { readonly group?: { readonly id: string } | null | undefined },
>(
  threads: ReadonlyArray<Thread>,
  sectionOf: (thread: Thread) => InboxSection,
): ReadonlyArray<{ readonly id: InboxSection; readonly threads: ReadonlyArray<Thread> }> {
  const groupRanks = new Map<string, number>();
  const ranks = threads.map((thread) => {
    const section = sectionOf(thread);
    const rank = INBOX_SECTIONS.findIndex(({ id }) => id === section);
    if (thread.group) {
      const id = thread.group.id;
      groupRanks.set(id, Math.min(rank, groupRanks.get(id) ?? rank));
    }
    return rank;
  });
  const sections = INBOX_SECTIONS.map(({ id }) => ({ id, threads: [] as Thread[] }));
  for (const [index, thread] of threads.entries()) {
    const rank = thread.group ? groupRanks.get(thread.group.id)! : ranks[index]!;
    sections[rank]!.threads.push(thread);
  }
  return sections;
}
