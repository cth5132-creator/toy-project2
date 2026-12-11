import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GuestGame } from "@/components/game/guest-game";
import type { AuthService, AuthState } from "@/lib/auth/types";
import type { RecordsService } from "@/lib/records/types";
import type { ShareOutcome, Sharer } from "@/lib/share/share";

const NORMAL = () => 0.99;

function fakeSharer(outcome: ShareOutcome = "shared", available = true) {
  const texts: string[] = [];
  const sharer: Sharer = {
    available: () => available,
    share: vi.fn(async (text: string) => {
      texts.push(text);
      return outcome;
    }),
  };
  return { sharer, texts };
}

function fakeAuth(state: AuthState): AuthService {
  return {
    watch(l) {
      l(state);
      return () => {};
    },
    signIn: vi.fn(async () => ({ ok: true as const })),
    signUp: vi.fn(async () => ({ ok: true as const })),
    changeNickname: vi.fn(async (nickname: string) => ({ ok: true as const, nickname })),
    signOut: vi.fn(async () => {}),
  };
}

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
async function playToResult() {
  click("게임 시작");
  click("도장");
  for (let i = 0; i < 31; i++) wait(1_000);
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 11, 12, 0, 0));
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("결과 화면의 점수 공유하기", () => {
  test("누르면 점수와 접속한 주소가 담긴 문구를 공유한다", async () => {
    const s = fakeSharer();
    render(<GuestGame random={NORMAL} sharer={s.sharer} />);
    await flush();
    await playToResult();
    click("점수 공유하기");
    await flush();
    expect(s.texts).toHaveLength(1);
    expect(s.texts[0]).toContain("점!");
    expect(s.texts[0]).toContain(`${window.location.origin}/`);
  });

  test("로그인하지 않은 플레이도 공유할 수 있다", async () => {
    const s = fakeSharer();
    render(<GuestGame random={NORMAL} auth={fakeAuth({ status: "signedOut" })} sharer={s.sharer} />);
    await flush();
    await playToResult();
    expect(screen.getByRole("button", { name: "점수 공유하기" })).toBeInTheDocument();
  });

  test("저장에 실패한 상태에서도 공유할 수 있고 문구에 닉네임이 없다", async () => {
    const s = fakeSharer();
    const records: RecordsService = {
      save: vi.fn(async () => ({ ok: false as const })),
      leaderboard: vi.fn(async () => ({ ok: true as const, data: { top: [], outside: null } })),
      myRecords: vi.fn(async () => ({ ok: true as const, data: { best: null, plays: [] } })),
    };
    render(
      <GuestGame
        random={NORMAL}
        auth={fakeAuth({ status: "signedIn", nickname: "도장왕" })}
        records={records}
        sharer={s.sharer}
      />
    );
    await flush();
    await playToResult();
    expect(screen.getByText(/저장하지 못했습니다/)).toBeInTheDocument();
    click("점수 공유하기");
    await flush();
    expect(s.texts[0]).not.toContain("도장왕");
  });

  test("복사되면 복사했어요가 보이고 잠시 뒤 사라지며 다시 눌러도 같다", async () => {
    const s = fakeSharer("copied");
    render(<GuestGame random={NORMAL} sharer={s.sharer} />);
    await flush();
    await playToResult();
    click("점수 공유하기");
    await flush();
    expect(screen.getByText("복사했어요")).toBeInTheDocument();
    wait(2_100);
    expect(screen.queryByText("복사했어요")).toBeNull();
    click("점수 공유하기");
    await flush();
    expect(screen.getByText("복사했어요")).toBeInTheDocument();
  });

  test("공유 시트로 보내거나 취소하거나 실패해도 안내 없이 결과 화면이 그대로다", async () => {
    for (const outcome of ["shared", "cancelled", "failed"] as const) {
      const s = fakeSharer(outcome);
      const { unmount } = render(<GuestGame random={NORMAL} sharer={s.sharer} />);
      await flush();
      await playToResult();
      click("점수 공유하기");
      await flush();
      expect(screen.queryByText("복사했어요")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByRole("button", { name: "한 판 더" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "순위표" })).toBeInTheDocument();
      unmount();
    }
  });

  test("공유도 복사도 쓸 수 없으면 버튼이 보이지 않는다", async () => {
    const s = fakeSharer("failed", false);
    render(<GuestGame random={NORMAL} sharer={s.sharer} />);
    await flush();
    await playToResult();
    expect(screen.queryByRole("button", { name: "점수 공유하기" })).toBeNull();
    expect(screen.getByText("30초 종료")).toBeInTheDocument();
  });

  test("공유해도 브라우저에 아무것도 저장되지 않는다", async () => {
    const s = fakeSharer("copied");
    render(<GuestGame random={NORMAL} sharer={s.sharer} />);
    await flush();
    await playToResult();
    click("점수 공유하기");
    await flush();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  test("공유 시트가 열려 있는 동안 다시 눌러도 한 번만 요청한다", async () => {
    let finish: (o: ShareOutcome) => void = () => {};
    const share = vi.fn(() => new Promise<ShareOutcome>((r) => (finish = r)));
    render(<GuestGame random={NORMAL} sharer={{ available: () => true, share }} />);
    await flush();
    await playToResult();
    click("점수 공유하기");
    click("점수 공유하기");
    expect(share).toHaveBeenCalledTimes(1);
    finish("shared");
    await flush();
    click("점수 공유하기");
    expect(share).toHaveBeenCalledTimes(2);
  });
});
