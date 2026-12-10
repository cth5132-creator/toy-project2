import type {
  Leaderboard,
  LeaderboardEntry,
  Loaded,
  MyRecords,
  PlayRecord,
  RecordsService,
  SaveInput,
  SaveResult,
} from "@/lib/records/types";

type DbError = { code?: string; message: string } | null;
type Rpc<T> = PromiseLike<{ data: T | null; error: DbError }>;

type BoardRow = {
  rank: number;
  nickname: string;
  accuracy: number | null;
  score: number;
  is_me: boolean;
};
type StandingRow = {
  rank: number;
  record_id: string;
  nickname: string;
  accuracy: number | null;
  score: number;
  achieved_at: string;
};
type PlayRow = {
  id: string;
  created_at: string;
  score: number;
  accuracy: number | null;
  reason: "time" | "strikes";
};

export const TOP_COUNT = 20;
export const RECENT_COUNT = 20;

// 이 모듈이 쓰는 Supabase 클라이언트의 부분만 적는다.
export type RecordsBackend = {
  rpc(name: "save_record", args: Record<string, unknown>): Rpc<number>;
  rpc(name: "leaderboard_top"): Rpc<BoardRow[]>;
  rpc(name: "my_standing"): Rpc<StandingRow[]>;
  from(table: "records"): {
    select(columns: string): {
      order(
        column: "created_at",
        options: { ascending: boolean }
      ): { limit(count: number): Rpc<PlayRow[]> };
    };
  };
};

const toEntry = (r: BoardRow): LeaderboardEntry => ({
  rank: Number(r.rank),
  nickname: r.nickname,
  accuracy: r.accuracy,
  score: r.score,
  isMe: r.is_me === true,
});

export function createSupabaseRecords(client: RecordsBackend): RecordsService {
  return {
    async save(input: SaveInput): Promise<SaveResult> {
      try {
        const { data, error } = await client.rpc("save_record", {
          p_id: input.id,
          p_score: input.score,
          p_correct: input.correct,
          p_handled: input.handled,
          p_strikes: input.strikes,
          p_missed: input.missed,
          p_reason: input.reason,
        });
        if (error) return { ok: false };
        return { ok: true, previousBest: data };
      } catch {
        return { ok: false };
      }
    },

    async leaderboard(signedIn): Promise<Loaded<Leaderboard>> {
      try {
        const [board, standing] = await Promise.all([
          client.rpc("leaderboard_top"),
          signedIn ? client.rpc("my_standing") : null,
        ]);
        if (board.error || !board.data) return { ok: false };
        if (standing && standing.error) return { ok: false };
        const top = board.data.map(toEntry);
        const mine = standing?.data?.[0];
        const outside =
          mine && Number(mine.rank) > TOP_COUNT
            ? toEntry({ ...mine, is_me: true })
            : null;
        return { ok: true, data: { top, outside } };
      } catch {
        return { ok: false };
      }
    },

    async myRecords(): Promise<Loaded<MyRecords>> {
      try {
        const [standing, plays] = await Promise.all([
          client.rpc("my_standing"),
          client
            .from("records")
            .select("id, created_at, score, accuracy, reason")
            .order("created_at", { ascending: false })
            .limit(RECENT_COUNT),
        ]);
        if (standing.error || plays.error) return { ok: false };
        const mine = standing.data?.[0];
        return {
          ok: true,
          data: {
            best: mine
              ? {
                  id: mine.record_id,
                  score: mine.score,
                  accuracy: mine.accuracy,
                  rank: Number(mine.rank),
                  achievedAt: mine.achieved_at,
                }
              : null,
            plays: (plays.data ?? []).map(
              (p): PlayRecord => ({
                id: p.id,
                playedAt: p.created_at,
                score: p.score,
                accuracy: p.accuracy,
                reason: p.reason,
              })
            ),
          },
        };
      } catch {
        return { ok: false };
      }
    },
  };
}
