import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import Home from "@/app/page";
import { GuestGame } from "@/components/game/guest-game";

// 이 파일의 게임 흐름 테스트는 로그인하지 않은 상태로 진행한다.
vi.mock("@/lib/auth/browser", () => ({
  getBrowserAuth: () => ({
    watch: (listener: (state: { status: "signedOut" }) => void) => {
      listener({ status: "signedOut" });
      return () => {};
    },
    signIn: async () => ({ ok: false, reason: "invalid" }),
    signUp: async () => ({ ok: false, reason: "unknown" }),
    changeNickname: async () => ({ ok: false, reason: "unknown" }),
    signOut: async () => {},
  }),
}));

vi.mock("@/lib/records/browser", () => ({
  getBrowserRecords: () => ({
    save: async () => ({ ok: true, previousBest: null }),
    leaderboard: async () => ({ ok: true, data: { top: [], outside: null } }),
    myRecords: async () => ({ ok: true, data: { best: null, plays: [] } }),
  }),
}));

const NORMAL = () => 0.99; // 항상 정상 서류

function stat(name: string) {
  return screen.getByRole("group", { name });
}
function start() {
  fireEvent.click(screen.getByRole("button", { name: "게임 시작" }));
}
function press(name: "도장" | "반려") {
  fireEvent.click(screen.getByRole("button", { name }));
}
function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 10, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("시작 화면", () => {
  test("홈은 게임 이름, 한 줄 소개, 규칙 세 줄, 게임 시작 버튼을 보여 준다", () => {
    render(<Home />);
    expect(
      screen.getByRole("heading", { level: 1, name: "결재 도장 찍기" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "쏟아지는 서류 더미 속에서 찍어도 되는 것만 골라 찍으세요. 잘못 찍으면 시말서입니다."
      )
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "게임 시작" })).toBeInTheDocument();
  });
});

describe("한 판 진행", () => {
  test("게임 시작을 누르면 30초, 1단계, 점수 0, 시말서 0장으로 첫 서류가 나온다", () => {
    render(<GuestGame random={NORMAL} />);
    start();
    expect(within(stat("남은 시간")).getByText("30")).toBeInTheDocument();
    expect(within(stat("단계")).getByText("1")).toBeInTheDocument();
    expect(within(stat("점수")).getByText("0")).toBeInTheDocument();
    expect(stat("시말서")).toHaveTextContent("○○○");
    expect(screen.getByRole("heading", { name: "결재 규정" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("article")).toHaveTextContent("기안자");
    expect(screen.getByRole("article")).toHaveTextContent("담당자 서명");
    expect(screen.getByRole("button", { name: "반려" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "도장" })).toBeInTheDocument();
  });

  test("시간이 흐르면 남은 시간이 줄고 7.5초마다 단계와 결재 규정이 하나씩 늘어난다", () => {
    render(<GuestGame random={NORMAL} />);
    start();
    wait(1100);
    expect(within(stat("남은 시간")).getByText("29")).toBeInTheDocument();
    // 서류를 처리하며 7.5초를 넘긴다 (놓친 서류는 점수에 영향이 없다).
    wait(6_500);
    expect(within(stat("단계")).getByText("2")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    wait(7_500);
    expect(within(stat("단계")).getByText("3")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  test("정상 서류에 도장을 찍으면 도장 표시와 판정 문구가 즉시 보인 뒤 다음 서류가 나온다", () => {
    render(<GuestGame random={NORMAL} />);
    start();
    press("도장");
    expect(screen.getByRole("status")).toHaveTextContent("+15점 (속도 +5)");
    expect(screen.getByRole("img", { name: "도장 찍힘" })).toBeInTheDocument();
    expect(within(stat("점수")).getByText("15")).toBeInTheDocument();
    press("반려"); // 판정 중 입력은 무시된다.
    expect(within(stat("점수")).getByText("15")).toBeInTheDocument();
    expect(stat("시말서")).toHaveTextContent("○○○");
    wait(800);
    expect(screen.queryByRole("img", { name: "도장 찍힘" })).toBeNull();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  test("정상 서류를 반려하면 시말서 안내와 이유가 보인다", () => {
    render(<GuestGame random={NORMAL} />);
    start();
    press("반려");
    expect(screen.getByRole("status")).toHaveTextContent("시말서");
    expect(screen.getByRole("status")).toHaveTextContent("정상 서류");
    expect(stat("시말서")).toHaveTextContent("●○○");
  });

  test("처리 제한 시간 안에 처리하지 못하면 놓친 서류 안내가 보이고 시말서는 그대로다", () => {
    render(<GuestGame random={NORMAL} />);
    start();
    wait(4100);
    expect(screen.getByRole("status")).toHaveTextContent("놓친 서류");
    expect(stat("시말서")).toHaveTextContent("○○○");
    expect(within(stat("점수")).getByText("0")).toBeInTheDocument();
  });
});

describe("결과 화면", () => {
  function playToStrikeEnd() {
    start();
    for (let i = 0; i < 3; i++) {
      press("반려"); // 정상 서류 반려 = 시말서
      wait(800);
    }
  }

  test("시말서 3장이 되면 판정을 보여 준 뒤 강조된 종료 사유와 함께 결과 화면으로 간다", () => {
    render(<GuestGame random={NORMAL} />);
    start();
    press("반려");
    wait(800);
    press("반려");
    wait(800);
    press("반려");
    expect(screen.getByRole("status")).toHaveTextContent("시말서"); // 아직 플레이 화면
    wait(800);
    expect(screen.getByText("시말서 3장 — 즉시 종료")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "최종 점수" })).getByText("0")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "정확도" })).getByText("0%")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "올바른 처리" })).getByText("0 / 3장")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "시말서" })).toHaveTextContent("●●●");
    expect(within(screen.getByRole("group", { name: "놓친 서류" })).getByText("0장")).toBeInTheDocument();
    expect(
      screen.getByText("로그인하지 않은 플레이는 기록되지 않습니다.")
    ).toBeInTheDocument();
  });

  test("30초가 지나면 30초 종료와 함께 결과 화면으로 가고, 처리한 서류가 없으면 정확도는 –이다", () => {
    render(<GuestGame random={NORMAL} />);
    start();
    wait(30_100);
    expect(screen.getByText("30초 종료")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "정확도" })).getByText("–")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "올바른 처리" })).getByText("0 / 0장")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "놓친 서류" })).not.toHaveTextContent("0장");
  });

  test("한 판 더를 누르면 모든 값이 초기화된 새 판이 바로 시작된다", () => {
    render(<GuestGame random={NORMAL} />);
    playToStrikeEnd();
    fireEvent.click(screen.getByRole("button", { name: "한 판 더" }));
    expect(within(stat("남은 시간")).getByText("30")).toBeInTheDocument();
    expect(within(stat("점수")).getByText("0")).toBeInTheDocument();
    expect(stat("시말서")).toHaveTextContent("○○○");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  test("그만하기를 누르면 시작 화면으로 돌아간다", () => {
    render(<GuestGame random={NORMAL} />);
    playToStrikeEnd();
    fireEvent.click(screen.getByRole("button", { name: "그만하기" }));
    expect(screen.getByRole("heading", { level: 1, name: "결재 도장 찍기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "게임 시작" })).toBeInTheDocument();
  });

  test("결과 화면의 순위표 버튼은 안내 창 없이 순위표 화면으로 이동한다", () => {
    render(<GuestGame random={NORMAL} />);
    playToStrikeEnd();
    expect(screen.queryByRole("button", { name: "랭킹 확인" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "순위표" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "순위표" })).toBeInTheDocument();
  });

  test("한 판의 결과는 브라우저 저장소에 남지 않는다", () => {
    render(<GuestGame random={NORMAL} />);
    playToStrikeEnd();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });
});
