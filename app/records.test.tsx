import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GuestGame } from "@/components/game/guest-game";
import type { AuthService, AuthState } from "@/lib/auth/types";
import type {
  Leaderboard,
  Loaded,
  MyRecords,
  RecordsService,
  SaveInput,
  SaveResult,
} from "@/lib/records/types";

const NORMAL = () => 0.99;

function fakeAuth(initial: AuthState) {
  const service: AuthService = {
    watch(l) {
      l(initial);
      return () => {};
    },
    signIn: vi.fn(async () => ({ ok: true as const })),
    signUp: vi.fn(async () => ({ ok: true as const })),
    changeNickname: vi.fn(async (nickname: string) => ({ ok: true as const, nickname })),
    signOut: vi.fn(async () => {}),
  };
  return service;
}
const SIGNED_IN: AuthState = { status: "signedIn", nickname: "도장왕" };
const SIGNED_OUT: AuthState = { status: "signedOut" };

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
function defer<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function fakeRecords(overrides: Partial<RecordsService> = {}) {
  const service: RecordsService = {
    save: vi.fn(async (): Promise<SaveResult> => ({ ok: true, previousBest: null })),
    leaderboard: vi.fn(
      async (): Promise<Loaded<Leaderboard>> => ({
        ok: true,
        data: { top: [], outside: null },
      })
    ),
    myRecords: vi.fn(
      async (): Promise<Loaded<MyRecords>> => ({
        ok: true,
        data: { best: null, plays: [] },
      })
    ),
    ...overrides,
  };
  return service;
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}
function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}
// 정상 서류 하나를 도장 찍어 점수를 만든 뒤 시말서 3장은 아니고 30초로 끝낸다.
function playToTimeEnd() {
  click("게임 시작");
  click("도장");
  wait(30_100);
}
function playToStrikeEnd() {
  click("게임 시작");
  for (let i = 0; i < 3; i++) {
    click("반려");
    wait(800);
  }
}
async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 10, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("점수 저장", () => {
  test("로그인한 상태로 판이 끝나면 조작 없이 그 판의 값이 저장되고 저장 중이 먼저 보인다", async () => {
    const d = defer<SaveResult>();
    const records = fakeRecords({ save: vi.fn(() => d.promise) });
    render(
      <GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} records={records} newId={() => "id-1"} />
    );
    playToTimeEnd();
    // 결과 화면은 저장 결과를 기다리지 않는다.
    expect(screen.getByText("30초 종료")).toBeInTheDocument();
    expect(screen.getByText("기록을 저장하는 중…")).toBeInTheDocument();
    expect(records.save).toHaveBeenCalledTimes(1);
    expect(records.save).toHaveBeenCalledWith({
      id: "id-1",
      score: 15,
      correct: 1,
      handled: 1,
      strikes: 0,
      missed: expect.any(Number),
      reason: "time",
    });
    d.resolve({ ok: true, previousBest: null });
    await flush();
    expect(screen.getByText("기록에 저장했어요")).toBeInTheDocument();
    expect(screen.queryByText("기록을 저장하는 중…")).toBeNull();
  });

  test("시말서 3장으로 끝난 판도 종료 사유와 함께 저장된다", async () => {
    const records = fakeRecords();
    render(
      <GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} records={records} newId={() => "id-2"} />
    );
    playToStrikeEnd();
    expect(records.save).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "strikes", strikes: 3, handled: 3, correct: 0, score: 0 })
    );
  });

  test("이전 최고 점수보다 높으면 최고 기록 갱신과 이전 최고 점수가 보인다", async () => {
    const records = fakeRecords({
      save: vi.fn(async () => ({ ok: true as const, previousBest: 10 })),
    });
    render(<GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} records={records} />);
    playToTimeEnd();
    await flush();
    expect(screen.getByText("최고 기록 갱신")).toBeInTheDocument();
    expect(screen.getByText("이전 최고 10점")).toBeInTheDocument();
  });

  test("최고 기록이 아니거나 처음 저장하는 판에는 갱신 표시가 없다", async () => {
    const lower = fakeRecords({
      save: vi.fn(async () => ({ ok: true as const, previousBest: 300 })),
    });
    const { unmount } = render(
      <GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} records={lower} />
    );
    playToTimeEnd();
    await flush();
    expect(screen.getByText("기록에 저장했어요")).toBeInTheDocument();
    expect(screen.queryByText("최고 기록 갱신")).toBeNull();
    unmount();

    render(<GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} records={fakeRecords()} />);
    playToTimeEnd();
    await flush();
    expect(screen.queryByText("최고 기록 갱신")).toBeNull();
  });

  test("저장에 실패하면 안내와 다시 시도가 보이고, 다시 시도하면 같은 판이 저장된다", async () => {
    const save = vi
      .fn<(i: SaveInput) => Promise<SaveResult>>()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, previousBest: null });
    render(
      <GuestGame
        random={NORMAL}
        auth={fakeAuth(SIGNED_IN)}
        records={fakeRecords({ save })}
        newId={() => "same"}
      />
    );
    playToTimeEnd();
    await flush();
    expect(screen.getByRole("alert")).toHaveTextContent("기록을 저장하지 못했습니다");
    expect(within(screen.getByRole("group", { name: "최종 점수" })).getByText("15")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "정확도" })).toBeInTheDocument();

    click("다시 시도");
    expect(screen.getByText("기록을 저장하는 중…")).toBeInTheDocument();
    await flush();
    expect(screen.getByText("기록에 저장했어요")).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[0][0]).toEqual(save.mock.calls[1][0]);
  });

  test("로그인하지 않은 판은 저장하지 않고 로그인 안내가 그대로 보인다", () => {
    const records = fakeRecords();
    render(<GuestGame random={NORMAL} auth={fakeAuth(SIGNED_OUT)} records={records} />);
    playToTimeEnd();
    expect(records.save).not.toHaveBeenCalled();
    expect(screen.getByText("로그인하지 않은 플레이는 기록되지 않습니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "로그인" })).toBeInTheDocument();
    expect(screen.queryByText("기록에 저장했어요")).toBeNull();
  });

  test("순위표를 보고 결과 화면으로 돌아와도 저장 상태 표시가 유지된다", async () => {
    render(<GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} records={fakeRecords()} />);
    playToTimeEnd();
    await flush();
    click("순위표");
    await flush();
    click("← 돌아가기");
    expect(screen.getByText("30초 종료")).toBeInTheDocument();
    expect(screen.getByText("기록에 저장했어요")).toBeInTheDocument();
  });

  test("랭킹 확인 안내 창은 없어지고 순위표 버튼이 대신한다", () => {
    render(<GuestGame random={NORMAL} auth={fakeAuth(SIGNED_OUT)} records={fakeRecords()} />);
    playToTimeEnd();
    expect(screen.queryByRole("button", { name: "랭킹 확인" })).toBeNull();
    click("순위표");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "순위표" })).toBeInTheDocument();
  });
});

describe("진입점", () => {
  test("로그인한 시작 화면에는 순위표와 내 기록이, 비로그인에는 순위표만 있다", () => {
    const { unmount } = render(
      <GuestGame auth={fakeAuth(SIGNED_IN)} records={fakeRecords()} />
    );
    expect(screen.getByRole("button", { name: "순위표" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "내 기록" })).toBeInTheDocument();
    unmount();
    render(<GuestGame auth={fakeAuth(SIGNED_OUT)} records={fakeRecords()} />);
    expect(screen.getByRole("button", { name: "순위표" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "내 기록" })).toBeNull();
  });
});

describe("순위표", () => {
  const top = [
    { rank: 1, nickname: "결재의신", accuracy: 96, score: 428, isMe: false },
    { rank: 2, nickname: "도장왕", accuracy: null, score: 300, isMe: true },
  ];

  test("순위, 닉네임, 정확도, 점수가 보이고 내 줄이 강조된다", async () => {
    const records = fakeRecords({
      leaderboard: vi.fn(async () => ({ ok: true as const, data: { top, outside: null } })),
    });
    render(<GuestGame auth={fakeAuth(SIGNED_IN)} records={records} />);
    click("순위표");
    await flush();
    expect(records.leaderboard).toHaveBeenCalledWith(true);
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("1");
    expect(rows[0]).toHaveTextContent("결재의신");
    expect(rows[0]).toHaveTextContent("정확도 96%");
    expect(rows[0]).toHaveTextContent("428");
    expect(rows[1]).toHaveTextContent("정확도 –");
    expect(rows[1]).toHaveAttribute("aria-current", "true");
    expect(rows[0]).not.toHaveAttribute("aria-current");
    // 로그인 상태에서는 로그인 안내가 없다.
    expect(screen.queryByText(/로그인하면 내 점수가/)).toBeNull();
  });

  test("20위 밖이면 목록 아래에 구분 표시와 내 줄이 따로 보인다", async () => {
    const records = fakeRecords({
      leaderboard: vi.fn(async () => ({
        ok: true as const,
        data: {
          top: [top[0]],
          outside: { rank: 47, nickname: "도장왕", accuracy: 78, score: 138, isMe: true },
        },
      })),
    });
    render(<GuestGame auth={fakeAuth(SIGNED_IN)} records={records} />);
    click("순위표");
    await flush();
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent("47");
    expect(rows[1]).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("separator")).toBeInTheDocument();
  });

  test("비로그인 상태에서도 열리고 로그인 안내와 로그인 링크가 보인다", async () => {
    const records = fakeRecords({
      leaderboard: vi.fn(async () => ({ ok: true as const, data: { top, outside: null } })),
    });
    render(<GuestGame auth={fakeAuth(SIGNED_OUT)} records={records} />);
    click("순위표");
    await flush();
    expect(records.leaderboard).toHaveBeenCalledWith(false);
    expect(screen.getByText(/로그인하면 내 점수가/)).toBeInTheDocument();
    click("로그인");
    expect(screen.getByRole("heading", { level: 1, name: "로그인" })).toBeInTheDocument();
  });

  test("저장된 판이 없으면 빈 상태 안내와 게임 시작이 보인다", async () => {
    render(<GuestGame auth={fakeAuth(SIGNED_IN)} records={fakeRecords()} />);
    click("순위표");
    await flush();
    expect(screen.getByText("아직 기록된 판이 없습니다")).toBeInTheDocument();
    click("게임 시작");
    expect(screen.getByRole("button", { name: "도장" })).toBeInTheDocument();
  });

  test("불러오는 동안 불러오는 중이 보이고, 실패하면 오류와 다시 시도가 보인다", async () => {
    const d = defer<Loaded<Leaderboard>>();
    const leaderboard = vi
      .fn<(s: boolean) => Promise<Loaded<Leaderboard>>>()
      .mockReturnValueOnce(d.promise)
      .mockResolvedValueOnce({ ok: true, data: { top, outside: null } });
    render(<GuestGame auth={fakeAuth(SIGNED_OUT)} records={fakeRecords({ leaderboard })} />);
    click("순위표");
    expect(screen.getByRole("status", { name: "불러오는 중" })).toBeInTheDocument();
    d.resolve({ ok: false });
    await flush();
    expect(screen.getByRole("alert")).toHaveTextContent("순위표를 불러오지 못했습니다");
    click("다시 시도");
    expect(screen.getByRole("status", { name: "불러오는 중" })).toBeInTheDocument();
    await flush();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  test("열 때마다 다시 불러온다", async () => {
    const records = fakeRecords();
    render(<GuestGame auth={fakeAuth(SIGNED_OUT)} records={records} />);
    click("순위표");
    await flush();
    click("← 돌아가기");
    click("순위표");
    await flush();
    expect(records.leaderboard).toHaveBeenCalledTimes(2);
  });

  test("돌아가기는 시작 화면으로 돌아간다", async () => {
    render(<GuestGame auth={fakeAuth(SIGNED_OUT)} records={fakeRecords()} />);
    click("순위표");
    await flush();
    click("← 돌아가기");
    expect(screen.getByRole("heading", { level: 1, name: "결재 도장 찍기" })).toBeInTheDocument();
  });
});

describe("내 기록", () => {
  const data: MyRecords = {
    best: {
      id: "b",
      score: 312,
      accuracy: 93,
      rank: 8,
      achievedAt: new Date(2026, 11, 9, 23, 2).toISOString(),
    },
    plays: [
      { id: "a", playedAt: new Date(2026, 11, 10, 14, 41).toISOString(), score: 235, accuracy: 86, reason: "time" },
      { id: "b", playedAt: new Date(2026, 11, 9, 23, 2).toISOString(), score: 312, accuracy: 93, reason: "strikes" },
      { id: "c", playedAt: new Date(2026, 11, 9, 22, 0).toISOString(), score: 0, accuracy: null, reason: "time" },
    ],
  };

  test("최고 기록 카드와 최근 플레이 목록, 최고 기록 표시가 보인다", async () => {
    const records = fakeRecords({ myRecords: vi.fn(async () => ({ ok: true as const, data })) });
    render(<GuestGame auth={fakeAuth(SIGNED_IN)} records={records} />);
    click("내 기록");
    await flush();
    expect(screen.getByRole("heading", { level: 1, name: "내 기록" })).toBeInTheDocument();
    const best = screen.getByRole("group", { name: "내 최고 기록" });
    expect(best).toHaveTextContent("312");
    expect(best).toHaveTextContent("정확도 93%");
    expect(best).toHaveTextContent("전체 8위");
    expect(best).toHaveTextContent("12월 9일 달성");
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("12월 10일 오후 2:41");
    expect(rows[0]).toHaveTextContent("235점");
    expect(rows[0]).toHaveTextContent("정확도 86%");
    expect(rows[0]).toHaveTextContent("30초 종료");
    expect(rows[0]).not.toHaveTextContent("최고 기록");
    expect(rows[1]).toHaveTextContent("시말서 3장");
    expect(rows[1]).toHaveTextContent("최고 기록");
    expect(rows[2]).toHaveTextContent("정확도 –");
    click("순위표 보기");
    expect(screen.getByRole("heading", { level: 1, name: "순위표" })).toBeInTheDocument();
  });

  test("저장된 판이 없으면 빈 상태 안내와 게임 시작이 보인다", async () => {
    render(<GuestGame auth={fakeAuth(SIGNED_IN)} records={fakeRecords()} />);
    click("내 기록");
    await flush();
    expect(screen.getByText("아직 저장된 판이 없습니다")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "게임 시작" })).toBeInTheDocument();
  });

  test("불러오기에 실패하면 오류와 다시 시도가 보이고 다시 시도로 불러온다", async () => {
    const myRecords = vi
      .fn<() => Promise<Loaded<MyRecords>>>()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, data });
    render(<GuestGame auth={fakeAuth(SIGNED_IN)} records={fakeRecords({ myRecords })} />);
    click("내 기록");
    expect(screen.getByRole("status", { name: "불러오는 중" })).toBeInTheDocument();
    await flush();
    expect(screen.getByRole("alert")).toHaveTextContent("기록을 불러오지 못했습니다");
    click("다시 시도");
    await flush();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });
});

describe("판 식별자", () => {
  test("crypto.randomUUID가 없는 환경에서도 UUID 형식의 id로 저장한다", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (a: Uint8Array) => a.fill(7),
    });
    const records = fakeRecords();
    render(<GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} records={records} />);
    playToTimeEnd();
    const { id } = (records.save as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    vi.unstubAllGlobals();
  });
});
