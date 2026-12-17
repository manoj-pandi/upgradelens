import { describe, expect, it } from "vitest";
import { toWholePercents } from "@/lib/percentages";

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

describe("toWholePercents", () => {
  it("rounds 10 and 6 to 63% and 37%", () => {
    expect(toWholePercents([10, 6])).toEqual([63, 37]);
  });

  it("splits three equal parts into 34 / 33 / 33", () => {
    const result = toWholePercents([1, 1, 1]);
    expect(result).toEqual([34, 33, 33]);
    expect(sum(result)).toBe(100);
  });

  it("always adds up to 100", () => {
    for (const counts of [[1, 2], [7, 3, 5], [1, 1, 1, 1, 1, 1, 1], [99, 1], [16, 0]]) {
      expect(sum(toWholePercents(counts))).toBe(100);
    }
  });

  it("returns zeros when there is nothing to count", () => {
    expect(toWholePercents([0, 0])).toEqual([0, 0]);
  });
});
