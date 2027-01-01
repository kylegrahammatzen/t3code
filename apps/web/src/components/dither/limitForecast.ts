const MINUTE = 60_000;
/** Before this share of a window has passed, its spend says too little about the pace. */
const MIN_ELAPSED_SHARE = 0.05;
/** Samples further apart than this were taken with the app closed, so the line between is a guess. */
const MAX_SAMPLE_GAP_MS = 90 * MINUTE;
const SPENT_PERCENT = 99.5;

export interface LimitSample {
  readonly at: number;
  readonly used: number;
  readonly resetsAt: number | null;
}

export interface LimitForecastMember {
  /** The member's share of its pool, from 0 to 1. */
  readonly share: number;
  readonly used: number;
  readonly resetsAt: number | null;
  readonly durationMs: number | null;
  /** Oldest first. */
  readonly samples: readonly LimitSample[];
}

export interface LimitReading {
  readonly used: number;
  readonly estimated: boolean;
}

function betweenSamples(before: LimitSample, after: LimitSample, at: number): LimitReading {
  const estimated = after.at - before.at > MAX_SAMPLE_GAP_MS;
  const reset = before.resetsAt;
  if (reset !== null && reset > before.at && reset < after.at) {
    return at < reset
      ? { used: before.used, estimated }
      : { used: (after.used * (at - reset)) / (after.at - reset), estimated };
  }
  // Spend never falls inside a window, so a drop is a reset whose time is unknown.
  if (after.used < before.used) return { used: before.used, estimated };
  const progress = (at - before.at) / (after.at - before.at);
  return { used: before.used + (after.used - before.used) * progress, estimated };
}

function memberReader(member: LimitForecastMember, now: number) {
  const { used, resetsAt } = member;
  const durationMs = member.durationMs !== null && member.durationMs > 0 ? member.durationMs : null;
  const known: readonly LimitSample[] = [
    ...member.samples.filter((sample) => sample.at < now),
    { at: now, used, resetsAt },
  ];
  const elapsed = resetsAt === null || durationMs === null ? 0 : now - (resetsAt - durationMs);
  const pace =
    durationMs !== null && elapsed < durationMs && elapsed >= durationMs * MIN_ELAPSED_SHARE
      ? used / elapsed
      : null;

  const read = (at: number): LimitReading | null => {
    if (at > now) {
      if (resetsAt === null || durationMs === null || pace === null) return null;
      const spent =
        at < resetsAt ? used + pace * (at - now) : pace * ((at - resetsAt) % durationMs);
      return { used: Math.min(100, spent), estimated: true };
    }
    const next = known.findIndex((sample) => sample.at >= at);
    const after = known[next];
    if (!after) return null;
    if (after.at === at) return { used: after.used, estimated: false };
    const before = known[next - 1];
    if (before) return betweenSamples(before, after, at);
    // Nothing was recorded this early, but a window is known to open at zero.
    if (after.resetsAt === null || durationMs === null) return null;
    const opened = after.resetsAt - durationMs;
    if (at < opened || after.at <= opened) return null;
    return { used: (after.used * (at - opened)) / (after.at - opened), estimated: true };
  };

  const first = known[0]!;
  const start =
    first.resetsAt !== null && durationMs !== null
      ? Math.min(first.at, first.resetsAt - durationMs)
      : first.at;
  return { read, start };
}

/** What a pool has used over time: recorded where it can be, estimated from its pace elsewhere. */
export function forecastLimit(members: readonly LimitForecastMember[], now: number) {
  const readers = members.map((member) => ({
    share: member.share,
    ...memberReader(member, now),
  }));

  const readingAt = (at: number): LimitReading | null => {
    let used = 0;
    let estimated = false;
    for (const { share, read } of readers) {
      const reading = read(at);
      if (reading === null) return null;
      used += reading.used * share;
      estimated ||= reading.estimated;
    }
    return readers.length === 0 ? null : { used, estimated };
  };

  /** When members of the pool reset, soonest first. */
  const resetsUntil = (until: number): readonly number[] =>
    [
      ...new Set(
        members.flatMap(({ resetsAt, durationMs }) => {
          const resets: number[] = [];
          if (resetsAt === null || resetsAt <= now || durationMs === null || durationMs < MINUTE)
            return resets;
          for (let at = resetsAt; at <= until; at += durationMs) resets.push(at);
          return resets;
        }),
      ),
    ].toSorted((left, right) => left - right);

  // The next reset may be beyond the visible half of the chart. Until then the pool's
  // usage only increases, so find the first spent minute without scanning the whole window.
  const spentBeforeReset = (): number | null => {
    let low = now;
    let high = Math.min(...members.map(({ resetsAt }) => resetsAt ?? Infinity)) - 1;
    if (!Number.isFinite(high) || high < now) return null;
    if ((readingAt(now)?.used ?? 0) >= SPENT_PERCENT) return now;
    if ((readingAt(high)?.used ?? 0) < SPENT_PERCENT) return null;
    while (high - low > MINUTE) {
      const mid = low + Math.floor((high - low) / 2);
      if ((readingAt(mid)?.used ?? 0) >= SPENT_PERCENT) high = mid;
      else low = mid;
    }
    return high;
  };

  const hasPace = readingAt(now + MINUTE) !== null;
  // A pooled reading needs a value from every account.
  const historyStart = Math.max(...readers.map(({ start }) => start));
  return {
    readingAt,
    resetsUntil,
    spentAt: hasPace ? spentBeforeReset() : null,
    hasPace,
    historyStart,
  };
}
