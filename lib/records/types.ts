import type { EndReason } from "@/lib/game/round";

// 저장할 한 판. id는 판마다 한 번 만들어 다시 시도해도 같은 값을 쓴다.
export type SaveInput = {
  id: string;
  score: number;
  correct: number;
  handled: number;
  strikes: number;
  missed: number;
  reason: EndReason;
};

export type SaveResult =
  | { ok: true; previousBest: number | null }
  | { ok: false };

export type LeaderboardEntry = {
  rank: number;
  nickname: string;
  accuracy: number | null;
  score: number;
  isMe: boolean;
};

export type Leaderboard = {
  top: LeaderboardEntry[];
  // 로그인했지만 상위 20명 밖일 때의 내 줄.
  outside: LeaderboardEntry | null;
};

export type PlayRecord = {
  id: string;
  playedAt: string;
  score: number;
  accuracy: number | null;
  reason: EndReason;
};

export type MyRecords = {
  best: {
    id: string;
    score: number;
    accuracy: number | null;
    rank: number;
    achievedAt: string;
  } | null;
  plays: PlayRecord[];
};

export type Loaded<T> = { ok: true; data: T } | { ok: false };

export type RecordsService = {
  save(input: SaveInput): Promise<SaveResult>;
  leaderboard(signedIn: boolean): Promise<Loaded<Leaderboard>>;
  myRecords(): Promise<Loaded<MyRecords>>;
};
