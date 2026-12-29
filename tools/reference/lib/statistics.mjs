/**
 * The concurrency values to try on a machine: powers of two, every core, and Remotion's documented
 * default, which is half of the CPU threads and at most 8.
 */
export function concurrencyLevels(cores) {
  const usual = Math.min(8, Math.max(1, Math.floor(cores / 2)));
  return [...new Set([1, 2, 4, 8, 16, 32, 64, usual, cores])].filter((n) => n <= cores).sort((a, b) => a - b);
}

export function summarise(values) {
  if (values.length === 0) throw new Error("No values");
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  const mean = values.reduce((a, b) => a + b) / values.length;
  return {
    runs: values.length,
    median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    min: sorted[0],
    max: sorted.at(-1),
    mean,
    // Sample standard deviation. One run has none.
    deviation: values.length > 1 ? Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1)) : null,
  };
}

/** The concurrency with the lowest median total time, and every other one whose range overlaps with it. */
export function choose(summary) {
  const best = summary.reduce((a, b) => (b.totalMs.median < a.totalMs.median ? b : a));
  const tiedWith = summary.filter((row) => row !== best && row.totalMs.min <= best.totalMs.max).map((row) => row.concurrency);
  return { concurrency: best.concurrency, tiedWith };
}
