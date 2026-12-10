import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GuestGame } from "@/components/game/guest-game";
import type { AuthService, AuthState } from "@/lib/auth/types";
import type { RecordsService } from "@/lib/records/types";
import type { SoundName, SoundPlayer } from "@/lib/sound/types";

const NORMAL = () => 0.99; // 항상 정상 서류

type Call = [string, number | boolean | undefined];
function fakeSound() {
  const calls: Call[] = [];
  const player: SoundPlayer = {
    unlock: vi.fn(() => void calls.push(["unlock", undefined])),
    play: vi.fn((name: SoundName, delay?: number) => void calls.push([name, delay ?? 0])),
    tick: vi.fn((high: boolean) => void calls.push(["tick", high])),
  };
  return {
    player,
    calls,
    names: () => calls.map((c) => c[0]),
    ticks: () => calls.filter((c) => c[0] === "tick").map((c) => c[1]),
    clear: () => (calls.length = 0),
  };
}

function fakeAuth(initial: AuthState = { status: "signedOut" }): AuthService {
  return {
    watch(l) {
      l(initial);
      return () => {};
    },
    signIn: vi.fn(async () => ({ ok: true as const })),
    signUp: vi.fn(async () => ({ ok: true as const })),
    changeNickname: vi.fn(async (nickname: string) => ({ ok: true as const, nickname })),
    signOut: vi.fn(async () => {}),
  };
}
const SIGNED_IN: AuthState = { status: "signedIn", nickname: "도장왕" };

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}
function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}
async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 10, 12, 0, 0));
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("소리가 나는 순간", () => {
  test("게임 시작을 누르면 소리를 낼 준비를 한다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    expect(s.names()).toContain("unlock");
  });

  test("도장은 도장 소리 뒤에 정답음이, 반려는 반려 소리 뒤에 오답음이 이어진다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    s.clear();
    click("도장");
    expect(s.calls).toEqual([
      ["stamp", 0],
      ["good", 0.09],
    ]);
    wait(800);
    s.clear();
    click("반려");
    expect(s.calls).toEqual([
      ["reject", 0],
      ["bad", 0.09],
    ]);
  });

  test("판정 중의 입력은 무시되어 소리도 나지 않는다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    click("도장");
    s.clear();
    click("반려");
    expect(s.calls).toEqual([]);
  });

  test("서류를 놓치면 놓침 소리만 난다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    s.clear();
    wait(4100);
    expect(s.names()).toEqual(["miss"]);
  });

  test("단계가 오르는 순간 단계 상승음이 난다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    wait(7_400);
    expect(s.names()).not.toContain("stage");
    wait(200);
    expect(s.names().filter((n) => n === "stage")).toHaveLength(1);
  });

  test("한 판이 끝나는 순간 마무리 소리가 한 번 난다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    wait(30_100);
    expect(s.names().filter((n) => n === "end")).toHaveLength(1);
    wait(2_000);
    expect(s.names().filter((n) => n === "end")).toHaveLength(1);
  });

  test("시말서 3장으로 끝나도 마무리 소리가 나고 째깍 소리는 없다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    for (let i = 0; i < 3; i++) {
      click("반려");
      wait(800);
    }
    expect(s.names().filter((n) => n === "end")).toHaveLength(1);
    expect(s.ticks()).toEqual([]);
  });
});

describe("긴장감 소리", () => {
  test("남은 시간이 5초보다 많을 때는 째깍 소리가 나지 않는다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    wait(24_900);
    expect(s.ticks()).toEqual([]);
  });

  test("5초부터 매초 째깍 소리가 나고 마지막 3초는 높은 음이다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    wait(25_100); // 남은 5초
    expect(s.ticks()).toEqual([false]);
    wait(1_000);
    expect(s.ticks()).toEqual([false, false]);
    wait(1_000);
    wait(1_000);
    wait(1_000);
    expect(s.ticks()).toEqual([false, false, true, true, true]);
  });

  test("끝난 뒤에는 째깍 소리가 이어지지 않는다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    for (let i = 0; i < 31; i++) wait(1_000);
    const count = s.ticks().length;
    wait(3_000);
    expect(s.ticks()).toHaveLength(count);
    expect(count).toBe(5);
  });
});

describe("최고 기록 갱신음", () => {
  function records(previousBest: number | null): RecordsService {
    return {
      save: vi.fn(async () => ({ ok: true as const, previousBest })),
      leaderboard: vi.fn(async () => ({ ok: true as const, data: { top: [], outside: null } })),
      myRecords: vi.fn(async () => ({ ok: true as const, data: { best: null, plays: [] } })),
    };
  }

  test("최고 기록 갱신이 나타나는 순간 팡파르가 한 번 난다", async () => {
    const s = fakeSound();
    render(
      <GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} records={records(10)} sound={s.player} />
    );
    click("게임 시작");
    click("도장");
    wait(30_100);
    await flush();
    expect(screen.getByText("최고 기록 갱신")).toBeInTheDocument();
    expect(s.names().filter((n) => n === "record")).toHaveLength(1);
  });

  test("갱신이 아니거나 처음 저장하는 판에는 나지 않는다", async () => {
    const s = fakeSound();
    const { unmount } = render(
      <GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} records={records(300)} sound={s.player} />
    );
    click("게임 시작");
    click("도장");
    wait(30_100);
    await flush();
    expect(s.names()).not.toContain("record");
    unmount();
    const t = fakeSound();
    render(
      <GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} records={records(null)} sound={t.player} />
    );
    click("게임 시작");
    click("도장");
    wait(30_100);
    await flush();
    expect(t.names()).not.toContain("record");
  });

  test("로그인하지 않은 판에는 나지 않는다", async () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} auth={fakeAuth()} records={records(0)} sound={s.player} />);
    click("게임 시작");
    click("도장");
    wait(30_100);
    await flush();
    expect(s.names()).not.toContain("record");
  });
});

describe("소리 켜기·끄기", () => {
  test("시작 화면에 지금 상태와 소리 끄기 버튼이 보이고, 끄면 소리 켜기로 바뀌며 선택이 기억된다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    expect(screen.getByText("효과음 켜짐")).toBeInTheDocument();
    click("소리 끄기");
    expect(screen.getByText("효과음 꺼짐")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "소리 켜기" })).toBeInTheDocument();
    expect(localStorage.length).toBe(1);
    s.clear();
    // 끌 때는 확인음이 없다.
    expect(s.names()).toEqual([]);
  });

  test("다시 켜면 확인음이 한 번 나고 저장된 기록이 지워진다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("소리 끄기");
    s.clear();
    click("소리 켜기");
    expect(s.names()).toContain("enable");
    expect(s.names().filter((n) => n === "enable")).toHaveLength(1);
    expect(screen.getByText("효과음 켜짐")).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });

  test("끈 상태로 기억되어 있으면 처음부터 꺼져 있고 어떤 소리도 나지 않는다", async () => {
    localStorage.setItem("sound-off", "1");
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    await flush();
    expect(screen.getByText("효과음 꺼짐")).toBeInTheDocument();
    click("게임 시작");
    click("도장");
    wait(30_100);
    expect(s.calls.filter((c) => c[0] !== "unlock")).toEqual([]);
  });

  test("플레이 화면에도 같은 버튼이 있고 한 판 중에 끄면 바로 적용된다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    expect(screen.getByText("효과음 켜짐")).toBeInTheDocument();
    click("소리 끄기");
    s.clear();
    click("도장");
    wait(30_100);
    expect(s.calls).toEqual([]);
    // 한 판의 진행은 달라지지 않는다.
    expect(screen.getByText("30초 종료")).toBeInTheDocument();
  });

  test("소리를 한 번도 바꾸지 않고 한 판을 해도 브라우저에는 아무것도 저장되지 않는다", () => {
    const s = fakeSound();
    render(<GuestGame random={NORMAL} sound={s.player} />);
    click("게임 시작");
    click("도장");
    wait(30_100);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
