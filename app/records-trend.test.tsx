import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GuestGame } from "@/components/game/guest-game";
import type { AuthState } from "@/lib/auth/types";
import type { Loaded, MyRecords, PlayRecord, RecordsService } from "@/lib/records/types";

const SIGNED_IN: AuthState = { status: "signedIn", nickname: "도장왕" };

function auth(state: AuthState) {
  return {
    watch(l: (s: AuthState) => void) {
      l(state);
      return () => {};
    },
    signIn: vi.fn(async () => ({ ok: true as const })),
    signUp: vi.fn(async () => ({ ok: true as const })),
    changeNickname: vi.fn(async (nickname: string) => ({ ok: true as const, nickname })),
    signOut: vi.fn(async () => {}),
  };
}

const play = (
  id: string,
  score: number,
  accuracy: number | null,
  reason: "time" | "strikes" = "time"
): PlayRecord => ({ id, playedAt: "2026-12-10T12:00:00Z", score, accuracy, reason });

function records(plays: PlayRecord[], bestId: string | null = plays[0]?.id ?? null): RecordsService {
  return {
    save: vi.fn(async () => ({ ok: true as const, previousBest: null })),
    leaderboard: vi.fn(async () => ({ ok: true as const, data: { top: [], outside: null } })),
    myRecords: vi.fn(
      async (): Promise<Loaded<MyRecords>> => ({
        ok: true,
        data: {
          best: bestId
            ? { id: bestId, score: 0, accuracy: null, rank: 1, achievedAt: "2026-12-10T12:00:00Z" }
            : null,
          plays,
        },
      })
    ),
  };
}

async function open(service: RecordsService) {
  render(<GuestGame auth={auth(SIGNED_IN)} records={service} />);
  await act(async () => {
    await Promise.resolve();
  });
  fireEvent.click(screen.getByRole("button", { name: "내 기록" }));
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("내 기록의 최근 흐름", () => {
  test("요약과 기준 판 수, 점수 흐름 그래프가 보이고 요약이 목록과 맞는다", async () => {
    // 최신이 앞. 평균 점수 (120+60+30)/3 = 70, 정확도 (90+80+70)/3 = 80
    await open(records([play("c", 120, 90), play("b", 60, 80, "strikes"), play("a", 30, 70)]));
    const section = screen.getByRole("region", { name: "최근 흐름" });
    expect(within(section).getByText("· 최근 3판")).toBeInTheDocument();
    const value = (label: string) =>
      within(section).getByText(label).parentElement!.querySelector("strong")!.textContent;
    expect(value("판 수")).toBe("3");
    expect(value("평균 점수")).toBe("70");
    expect(value("평균 정확도")).toBe("80%");
    expect(value("시말서 종료")).toBe("1");
    const chart = within(section).getByRole("img");
    expect(chart).toHaveAccessibleName(/최근 3판.*가장 최근 120점.*최고 120점/);
    expect(chart.children).toHaveLength(3);
    // 목록은 지금처럼 판마다 한 줄이다.
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  test("막대는 오래된 판이 왼쪽이고 최고 기록 판만 구별된다", async () => {
    await open(records([play("c", 100, 90), play("b", 50, 80), play("a", 25, 70)], "c"));
    const chart = within(screen.getByRole("region", { name: "최근 흐름" })).getByRole("img");
    const heights = [...chart.children].map((el) => (el as HTMLElement).style.height);
    expect(heights).toEqual(["25%", "50%", "100%"]);
    expect([...chart.children].map((el) => el.getAttribute("data-best"))).toEqual([null, null, "true"]);
  });

  test("최고 기록 판이 최근 판 밖이면 진한 막대 안내를 적지 않는다", async () => {
    await open(records([play("b", 40, 50), play("a", 20, 40)], "old"));
    const section = screen.getByRole("region", { name: "최근 흐름" });
    expect(within(section).queryByText(/진한 막대/)).toBeNull();
    expect(within(section).getByText(/가장 최근 40점/)).toBeInTheDocument();
  });

  test("정확도가 없는 판만 있으면 평균 정확도는 대시이고 0점 막대도 보인다", async () => {
    await open(records([play("b", 0, null), play("a", 0, null)]));
    const section = screen.getByRole("region", { name: "최근 흐름" });
    expect(within(section).getByText("평균 정확도").parentElement!.querySelector("strong")!.textContent).toBe("–");
    const chart = within(section).getByRole("img");
    for (const bar of chart.children) {
      expect(parseFloat((bar as HTMLElement).style.height)).toBeGreaterThan(0);
    }
  });

  test("판이 1판뿐이면 그래프 없이 요약만 보인다", async () => {
    await open(records([play("a", 77, 88)]));
    const section = screen.getByRole("region", { name: "최근 흐름" });
    expect(within(section).queryByRole("img")).toBeNull();
    expect(within(section).getByText("· 최근 1판")).toBeInTheDocument();
  });

  test("판이 없으면 빈 상태 그대로고 흐름은 보이지 않는다", async () => {
    await open(records([]));
    expect(screen.getByText("아직 저장된 판이 없습니다")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "최근 흐름" })).toBeNull();
  });

  test("불러오지 못하면 오류 안내가 나오고 흐름은 보이지 않으며 다시 시도하면 나타난다", async () => {
    const myRecords = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValue({
        ok: true,
        data: { best: null, plays: [play("b", 40, 50), play("a", 20, 40)] },
      });
    const service = { ...records([]), myRecords } as RecordsService;
    await open(service);
    expect(screen.queryByRole("region", { name: "최근 흐름" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole("region", { name: "최근 흐름" })).toBeInTheDocument();
    expect(myRecords).toHaveBeenCalledTimes(2);
  });

  test("한 화면을 여는 데 기록을 한 번만 불러온다", async () => {
    const service = records([play("b", 40, 50), play("a", 20, 40)]);
    await open(service);
    expect(service.myRecords).toHaveBeenCalledTimes(1);
  });
});
