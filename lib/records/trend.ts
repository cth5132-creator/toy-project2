import type { PlayRecord } from "@/lib/records/types";

export type Summary = {
  count: number;
  averageScore: number;
  // 정확도가 있는 판이 하나도 없으면 null.
  averageAccuracy: number | null;
  strikeEnds: number;
};

// plays는 최근 판이 앞에 오는 목록이다. 정확도가 없는 판(처리 0장)은 정확도 평균에서 뺀다.
export function summarizePlays(plays: PlayRecord[]): Summary {
  const accuracies = plays.flatMap((p) => (p.accuracy === null ? [] : [p.accuracy]));
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return {
    count: plays.length,
    averageScore: plays.length === 0 ? 0 : Math.round(mean(plays.map((p) => p.score))),
    averageAccuracy: accuracies.length === 0 ? null : Math.round(mean(accuracies)),
    strikeEnds: plays.filter((p) => p.reason === "strikes").length,
  };
}

export type Bar = {
  id: string;
  score: number;
  // 0~1. 이 그래프 안의 최고 점수 대비 비율이며 0점도 보이도록 바닥이 있다.
  ratio: number;
};

const MIN_RATIO = 0.06;

// 가장 오래된 판이 앞에 오도록 뒤집어 막대 목록을 만든다.
export function trendBars(plays: PlayRecord[]): Bar[] {
  const max = Math.max(0, ...plays.map((p) => p.score));
  return [...plays].reverse().map((p) => ({
    id: p.id,
    score: p.score,
    ratio: max === 0 ? MIN_RATIO : Math.max(MIN_RATIO, p.score / max),
  }));
}
