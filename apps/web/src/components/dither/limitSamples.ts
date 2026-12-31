import * as Schema from "effect/Schema";

import type { LimitSample } from "./limitForecast";

const MINUTE = 60_000;
const KEEP_MINUTES = 16 * 24 * 60;
const MAX_SAMPLES = 800;
/** An unchanged limit is still written this often, to tell a quiet hour from a closed app. */
const HEARTBEAT_MINUTES = 60;

/** Each entry stores the minute of the reading, the percentage used, and the reset minute. */
const StoredSample = Schema.Tuple([Schema.Number, Schema.Number, Schema.NullOr(Schema.Number)]);
export const StoredHistory = Schema.Record(Schema.String, Schema.Array(StoredSample));
export type LimitHistory = typeof StoredHistory.Type;

export function addLimitSample(
  history: LimitHistory,
  key: string,
  sample: LimitSample,
): LimitHistory {
  const at = Math.floor(sample.at / MINUTE);
  const samples = history[key] ?? [];
  const last = samples.at(-1);
  const resetsAt = sample.resetsAt === null ? null : Math.floor(sample.resetsAt / MINUTE);
  if (
    last &&
    (at < last[0] ||
      (sample.used === last[1] && resetsAt === last[2] && at - last[0] < HEARTBEAT_MINUTES))
  ) {
    return history;
  }
  // A provider can publish a reset and a new reading in the same minute. Keep the latest.
  const kept = samples
    .filter(([minute]) => minute > at - KEEP_MINUTES && minute < at)
    .slice(1 - MAX_SAMPLES);
  return { ...history, [key]: [...kept, [at, sample.used, resetsAt]] };
}

export function limitSamples(history: LimitHistory, key: string): readonly LimitSample[] {
  return (history[key] ?? []).map(([at, used, resetsAt]) => ({
    at: at * MINUTE,
    used,
    resetsAt: resetsAt === null ? null : resetsAt * MINUTE,
  }));
}
