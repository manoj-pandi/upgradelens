// Turns counts into whole percentages that always add up to exactly 100.
// "Largest remainder" rounding: round every share down, then hand the missing
// points to the shares that lost the most when rounding down.
// Example: 10 and 6 → 62.5% and 37.5% → 63% and 37%.
export const toWholePercents = (counts: number[]): number[] => {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) {
    return counts.map(() => 0);
  }

  const exact = counts.map((count) => (count / total) * 100);
  const percents = exact.map((value) => Math.floor(value));
  let missing = 100 - percents.reduce((sum, value) => sum + value, 0);

  // Biggest leftover first. On a tie, the earlier item wins, so the result never changes between renders.
  const order = exact
    .map((value, index) => ({ index: index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

  for (const item of order) {
    if (missing === 0) break;
    percents[item.index] = percents[item.index] + 1;
    missing = missing - 1;
  }
  return percents;
};
