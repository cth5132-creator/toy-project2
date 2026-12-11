import { describe, expect, test } from "vitest";

import { summarizePlays, trendBars } from "@/lib/records/trend";
import type { PlayRecord } from "@/lib/records/types";

const play = (id: string, score: number, accuracy: number | null, reason: "time" | "strikes" = "time"): PlayRecord => ({
  id,
  playedAt: "2026-12-10T12:00:00Z",
  score,
  accuracy,
  reason,
});

describe("요약 통계", () => {
  test("판 수, 평균 점수(반올림), 평균 정확도, 시말서 종료 수를 센다", () => {
    const s = summarizePlays([
      play("c", 100, 90),
      play("b", 55, 80, "strikes"),
      play("a", 10, 70, "strikes"),
    ]);
    expect(s).toEqual({ count: 3, averageScore: 55, averageAccuracy: 80, strikeEnds: 2 });
  });

  test("정확도가 없는 판은 정확도 평균에서 빼고 모두 없으면 null이다", () => {
    expect(summarizePlays([play("b", 40, 60), play("a", 0, null)]).averageAccuracy).toBe(60);
    expect(summarizePlays([play("a", 0, null)]).averageAccuracy).toBeNull();
  });
});

describe("점수 흐름 막대", () => {
  test("가장 오래된 판이 앞에 오고 높이는 최고 점수 대비 비율이다", () => {
    const bars = trendBars([play("c", 100, 90), play("b", 50, 80), play("a", 25, 70)]);
    expect(bars.map((b) => b.id)).toEqual(["a", "b", "c"]);
    expect(bars.map((b) => b.ratio)).toEqual([0.25, 0.5, 1]);
  });

  test("0점도 보이는 최소 높이가 있고 모두 0점이어도 같다", () => {
    const bars = trendBars([play("b", 0, null), play("a", 100, 50)]);
    expect(bars[1].ratio).toBeGreaterThan(0);
    expect(trendBars([play("a", 0, null), play("b", 0, null)]).every((b) => b.ratio > 0)).toBe(true);
  });
});
