import { describe, expect, test, vi } from "vitest";

import {
  createSupabaseRecords,
  type RecordsBackend,
} from "@/lib/records/supabase-records";

const input = {
  id: "play-1",
  score: 235,
  correct: 12,
  handled: 14,
  strikes: 2,
  missed: 1,
  reason: "time" as const,
};

function backend(impl: {
  save?: unknown;
  board?: unknown;
  standing?: unknown;
  plays?: unknown;
}) {
  const rpc = vi.fn((name: string) => {
    const map: Record<string, unknown> = {
      save_record: impl.save,
      leaderboard_top: impl.board,
      my_standing: impl.standing,
    };
    const value = map[name] as { data?: unknown; error?: unknown } | Error;
    if (value instanceof Error) return Promise.reject(value);
    return Promise.resolve({ data: value?.data ?? null, error: value?.error ?? null });
  });
  const limit = vi.fn(async () => {
    const v = impl.plays as { data?: unknown; error?: unknown };
    return { data: v?.data ?? null, error: v?.error ?? null };
  });
  const order = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ select: () => ({ order }) }));
  return { rpc, from, order, limit } as unknown as RecordsBackend & {
    rpc: typeof rpc;
    order: typeof order;
    limit: typeof limit;
  };
}

describe("save", () => {
  test("판의 값을 save_record로 보내고 이전 최고 점수를 돌려준다", async () => {
    const b = backend({ save: { data: 312 } });
    const r = await createSupabaseRecords(b).save(input);
    expect(r).toEqual({ ok: true, previousBest: 312 });
    expect(b.rpc).toHaveBeenCalledWith("save_record", {
      p_id: "play-1",
      p_score: 235,
      p_correct: 12,
      p_handled: 14,
      p_strikes: 2,
      p_missed: 1,
      p_reason: "time",
    });
  });

  test("처음 저장하는 판은 이전 최고 점수가 null이다", async () => {
    const b = backend({ save: { data: null } });
    expect(await createSupabaseRecords(b).save(input)).toEqual({
      ok: true,
      previousBest: null,
    });
  });

  test("오류가 나거나 요청이 실패하면 저장 실패로 돌려준다", async () => {
    const failed = backend({ save: { error: { message: "x" } } });
    expect(await createSupabaseRecords(failed).save(input)).toEqual({ ok: false });
    const thrown = backend({ save: new Error("network") });
    expect(await createSupabaseRecords(thrown).save(input)).toEqual({ ok: false });
  });
});

describe("leaderboard", () => {
  const rows = [
    { rank: 1, nickname: "가", accuracy: 90, score: 300, is_me: false },
    { rank: 2, nickname: "나", accuracy: null, score: 0, is_me: true },
  ];

  test("상위 목록을 순서대로 돌려주고 내 줄을 표시한다", async () => {
    const b = backend({ board: { data: rows } });
    const r = await createSupabaseRecords(b).leaderboard(false);
    expect(r).toEqual({
      ok: true,
      data: {
        top: [
          { rank: 1, nickname: "가", accuracy: 90, score: 300, isMe: false },
          { rank: 2, nickname: "나", accuracy: null, score: 0, isMe: true },
        ],
        outside: null,
      },
    });
    // 비로그인에는 내 순위를 묻지 않는다.
    expect(b.rpc).not.toHaveBeenCalledWith("my_standing");
  });

  test("로그인했고 20위 밖이면 내 줄을 따로 돌려준다", async () => {
    const standing = {
      data: [
        { rank: 47, record_id: "p", nickname: "나", accuracy: 78, score: 138, achieved_at: "t" },
      ],
    };
    const b = backend({ board: { data: rows }, standing });
    const r = await createSupabaseRecords(b).leaderboard(true);
    expect(r.ok && r.data.outside).toEqual({
      rank: 47,
      nickname: "나",
      accuracy: 78,
      score: 138,
      isMe: true,
    });
  });

  test("20위 안이면 따로 돌려주지 않고, 저장된 판이 없으면 줄이 없다", async () => {
    const inside = backend({
      board: { data: rows },
      standing: {
        data: [{ rank: 2, record_id: "p", nickname: "나", accuracy: 1, score: 1, achieved_at: "t" }],
      },
    });
    const a = await createSupabaseRecords(inside).leaderboard(true);
    expect(a.ok && a.data.outside).toBeNull();
    const none = backend({ board: { data: [] }, standing: { data: [] } });
    const c = await createSupabaseRecords(none).leaderboard(true);
    expect(c).toEqual({ ok: true, data: { top: [], outside: null } });
  });

  test("불러오기가 실패하면 실패로 돌려준다", async () => {
    const b = backend({ board: { error: { message: "x" } } });
    expect(await createSupabaseRecords(b).leaderboard(false)).toEqual({ ok: false });
    const t = backend({ board: new Error("net") });
    expect(await createSupabaseRecords(t).leaderboard(false)).toEqual({ ok: false });
  });
});

describe("myRecords", () => {
  test("최고 기록과 최근 20판을 최신순으로 돌려준다", async () => {
    const b = backend({
      standing: {
        data: [{ rank: 8, record_id: "p2", nickname: "나", accuracy: 93, score: 312, achieved_at: "d" }],
      },
      plays: {
        data: [
          { id: "p1", created_at: "t1", score: 235, accuracy: 86, reason: "time" },
          { id: "p2", created_at: "t0", score: 312, accuracy: 93, reason: "strikes" },
        ],
      },
    });
    const r = await createSupabaseRecords(b).myRecords();
    expect(b.order).toHaveBeenCalledWith("created_at", { ascending: false });
    expect(b.limit).toHaveBeenCalledWith(20);
    expect(r).toEqual({
      ok: true,
      data: {
        best: { id: "p2", score: 312, accuracy: 93, rank: 8, achievedAt: "d" },
        plays: [
          { id: "p1", playedAt: "t1", score: 235, accuracy: 86, reason: "time" },
          { id: "p2", playedAt: "t0", score: 312, accuracy: 93, reason: "strikes" },
        ],
      },
    });
  });

  test("저장된 판이 없으면 best가 null이고 목록이 비어 있다", async () => {
    const b = backend({ standing: { data: [] }, plays: { data: [] } });
    expect(await createSupabaseRecords(b).myRecords()).toEqual({
      ok: true,
      data: { best: null, plays: [] },
    });
  });

  test("한쪽이라도 실패하면 실패로 돌려준다", async () => {
    const b = backend({ standing: { data: [] }, plays: { error: { message: "x" } } });
    expect(await createSupabaseRecords(b).myRecords()).toEqual({ ok: false });
  });
});
