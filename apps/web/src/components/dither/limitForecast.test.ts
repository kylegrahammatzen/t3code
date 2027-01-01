import { describe, expect, it } from "vite-plus/test";

import { forecastLimit, type LimitForecastMember } from "./limitForecast";
import { addLimitSample, limitSamples } from "./limitSamples";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.parse("2026-06-10T12:00:00Z");
/** Four days into a weekly limit, 40% used: 10% a day. */
const weekly = (overrides: Partial<LimitForecastMember> = {}): LimitForecastMember => ({
  share: 1,
  used: 40,
  resetsAt: now + 3 * DAY,
  durationMs: 7 * DAY,
  samples: [],
  ...overrides,
});
const used = (forecast: ReturnType<typeof forecastLimit>, at: number) =>
  Math.round(forecast.readingAt(at)?.used ?? -1);

describe("forecastLimit", () => {
  it("carries the current pace up to the reset, then starts over", () => {
    const forecast = forecastLimit([weekly()], now);
    expect(used(forecast, now + 2 * DAY)).toBe(60);
    expect(used(forecast, now + 3 * DAY + 12 * HOUR)).toBe(5);
    expect(forecast.resetsUntil(now + 4 * DAY)).toEqual([now + 3 * DAY]);
    expect(forecast.spentAt).toBeNull();
  });

  it("says when a limit runs out before its reset", () => {
    const forecast = forecastLimit([weekly({ used: 80 })], now);
    expect(Math.abs(forecast.spentAt! - (now + DAY))).toBeLessThan(HOUR);
  });

  it("checks the full window when the next reset is outside the chart", () => {
    // One day at 20% per day leaves four days, beyond the 3.5 days drawn to the right.
    const forecast = forecastLimit([weekly({ used: 20, resetsAt: now + 6 * DAY })], now);
    expect(forecast.resetsUntil(now + 3.5 * DAY)).toEqual([]);
    expect(Math.abs(forecast.spentAt! - (now + 4 * DAY))).toBeLessThan(HOUR);
  });

  it("draws one mark when two accounts in a pool reset together", () => {
    const member = weekly({ share: 0.5 });
    const forecast = forecastLimit([member, member], now);
    expect(forecast.resetsUntil(now + 4 * DAY)).toEqual([now + 3 * DAY]);
  });

  it("does not project a stale reading into a new usage window", () => {
    const forecast = forecastLimit([weekly({ resetsAt: now - HOUR })], now);
    expect(forecast.hasPace).toBe(false);
    expect(forecast.readingAt(now + HOUR)).toBeNull();
    expect(forecast.resetsUntil(now + 8 * DAY)).toEqual([]);
  });

  it("marks only what was recorded as measured", () => {
    const sample = (hoursAgo: number, percent: number) => ({
      at: now - hoursAgo * HOUR,
      used: percent,
      resetsAt: now + 3 * DAY,
    });
    const forecast = forecastLimit(
      [weekly({ samples: [sample(30, 28), sample(2, 38), sample(1, 39)] })],
      now,
    );
    expect(forecast.readingAt(now - 1.5 * HOUR)).toMatchObject({ used: 38.5, estimated: false });
    // The app was closed for a day in between, and nothing was recorded before the first sample.
    expect(forecast.readingAt(now - 16 * HOUR)?.estimated).toBe(true);
    expect(forecast.readingAt(now - 48 * HOUR)?.estimated).toBe(true);
    expect(forecast.readingAt(now + HOUR)?.estimated).toBe(true);
  });

  it("starts a pooled chart when all accounts have a reading", () => {
    const first = { at: now - 2 * HOUR, used: 10, resetsAt: null };
    const pool = forecastLimit(
      [weekly({ share: 0.5 }), weekly({ share: 0.5, samples: [first], resetsAt: null })],
      now,
    );
    expect(pool.historyStart).toBe(first.at);
    expect(pool.readingAt(first.at)).not.toBeNull();
    expect(pool.readingAt(first.at - 1)).toBeNull();
    expect(forecastLimit([weekly({ resetsAt: null })], now).historyStart).toBe(now);
  });

  it("weighs the accounts of a pool, and makes no guess early in a window", () => {
    const pooled = forecastLimit([weekly({ share: 0.75 }), weekly({ share: 0.25, used: 80 })], now);
    expect(used(pooled, now)).toBe(50);
    const early = forecastLimit([weekly({ used: 1, resetsAt: now + 7 * DAY - HOUR })], now);
    expect(early.hasPace).toBe(false);
    expect(early.historyStart).toBe(now - HOUR);
    expect(early.readingAt(early.historyStart)).toEqual({ used: 0, estimated: true });
    expect(early.readingAt(early.historyStart - 1)).toBeNull();
    expect(early.readingAt(now + HOUR)).toBeNull();
  });
});

it("keeps an updated reset even when usage is unchanged and drops out-of-order reports", () => {
  const first = { at: 60_000, used: 10, resetsAt: null };
  const initial = addLimitSample({}, "weekly", first);
  const latest = { ...first, resetsAt: 600_000 };
  const updated = addLimitSample(initial, "weekly", latest);
  expect(limitSamples(updated, "weekly")).toEqual([latest]);
  expect(addLimitSample(updated, "weekly", { ...latest, at: 120_000 })).toBe(updated);
  expect(addLimitSample(updated, "weekly", { ...first, at: 0 })).toBe(updated);
});

it("keeps at most 800 readings from the last sixteen days for each window", () => {
  const id = "weekly";
  let history = addLimitSample({}, id, { at: now, used: 0, resetsAt: null });
  for (let minute = 1; minute <= 800; minute++) {
    history = addLimitSample(history, id, {
      at: now + minute * 60_000,
      used: minute / 10,
      resetsAt: null,
    });
  }
  const retained = limitSamples(history, id);
  expect(retained).toHaveLength(800);
  expect(retained[0]?.at).toBe(now + 60_000);
  const newest = { at: now + 17 * DAY, used: 4, resetsAt: null };
  expect(limitSamples(addLimitSample(history, id, newest), id)).toEqual([newest]);
});
