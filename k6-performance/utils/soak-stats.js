/**
 * Pure helpers for the endurance soak (Sprint 11.1, US-AF-1113).
 * Kept free of k6 imports so `node --test` can cover them.
 */

/** Parses k6-style durations such as '90s', '10m' or '1h' into seconds. */
function toSeconds(duration) {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/.exec(String(duration).trim());
  if (!match) throw new Error(`Unsupported duration: ${duration}`);
  const factor = { ms: 0.001, s: 1, m: 60, h: 3600 }[match[2]];
  return parseFloat(match[1]) * factor;
}

function average(values) {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Heap growth (%) from the average of the first window of samples to the average of the
 * last window. Returns null until the samples span at least two windows.
 *
 * @param {{t: number, heapMb: number}[]} samples time-ordered samples (t in ms)
 * @param {number} windowMs window length in ms
 * @param {number} nowMs time of the newest sample
 */
function heapGrowthPercent(samples, windowMs, nowMs) {
  if (samples.length < 2) return null;
  const first = samples[0].t;
  if (nowMs - first < 2 * windowMs) return null;
  const early = samples.filter((s) => s.t - first < windowMs).map((s) => s.heapMb);
  const late = samples.filter((s) => nowMs - s.t <= windowMs).map((s) => s.heapMb);
  if (!early.length || !late.length) return null;
  const earlyAvg = average(early);
  return earlyAvg > 0 ? ((average(late) - earlyAvg) / earlyAvg) * 100 : null;
}

module.exports = { toSeconds, average, heapGrowthPercent };
