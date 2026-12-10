import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GuestGame } from "@/components/game/guest-game";
import type { HapticName, Haptics } from "@/lib/haptics/types";
import type { SoundPlayer } from "@/lib/sound/types";

const NORMAL = () => 0.99; // 항상 정상 서류

function fakeHaptics(supported = true) {
  const calls: HapticName[] = [];
  const haptics: Haptics = {
    supported: () => supported,
    vibrate: vi.fn((name: HapticName) => void calls.push(name)),
  };
  return { haptics, calls, clear: () => (calls.length = 0) };
}

const silent: SoundPlayer = { unlock() {}, play() {}, tick() {} };

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}
function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}
async function mounted() {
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

async function setup(supported = true) {
  const v = fakeHaptics(supported);
  render(<GuestGame random={NORMAL} sound={silent} haptics={v.haptics} />);
  await mounted();
  return v;
}

describe("진동이 나는 순간", () => {
  test("도장이나 반려로 점수를 받으면 입력 즉시 짧은 진동이 한 번 난다", async () => {
    const v = await setup();
    click("게임 시작");
    v.clear();
    click("도장");
    expect(v.calls).toEqual(["tap"]);
    wait(800);
    v.clear();
    // 정상 서류만 나오므로 반려는 시말서다. 점수를 받는 반려는 아래 테스트에서 본다.
    click("반려");
    expect(v.calls).toEqual(["bad"]);
  });

  test("함정 서류를 반려하면 짧은 진동이 난다", async () => {
    const v = fakeHaptics();
    render(<GuestGame random={() => 0} sound={silent} haptics={v.haptics} />);
    await mounted();
    click("게임 시작");
    v.clear();
    click("반려");
    expect(v.calls).toEqual(["tap"]);
  });

  test("판정 중의 입력은 무시되어 진동도 나지 않는다", async () => {
    const v = await setup();
    click("게임 시작");
    click("도장");
    v.clear();
    click("반려");
    expect(v.calls).toEqual([]);
  });

  test("놓친 서류, 단계 상승, 째깍 구간에는 진동이 없고 30초 종료 때 한 번 난다", async () => {
    const v = await setup();
    click("게임 시작");
    v.clear();
    for (let i = 0; i < 31; i++) wait(1_000);
    expect(v.calls).toEqual(["end"]);
  });

  test("시말서 3장으로 끝나면 시말서 진동만 나고 종료 진동은 겹치지 않는다", async () => {
    const v = await setup();
    click("게임 시작");
    v.clear();
    for (let i = 0; i < 3; i++) {
      click("반려");
      wait(800);
    }
    expect(v.calls).toEqual(["bad", "bad", "bad"]);
  });
});

describe("진동 켜기·끄기", () => {
  test("시작 화면에 상태와 [진동 끄기]가 보이고 끄면 기억되며 효과음 선택은 그대로다", async () => {
    await setup();
    expect(screen.getByText("진동 켜짐")).toBeInTheDocument();
    click("진동 끄기");
    expect(screen.getByText("진동 꺼짐")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "진동 켜기" })).toBeInTheDocument();
    expect(localStorage.getItem("vibration-off")).toBe("1");
    expect(localStorage.getItem("sound-off")).toBeNull();
    expect(screen.getByText("효과음 켜짐")).toBeInTheDocument();
  });

  test("효과음을 꺼도 진동은 그대로 울린다", async () => {
    const v = await setup();
    click("소리 끄기");
    click("게임 시작");
    v.clear();
    click("도장");
    expect(v.calls).toEqual(["tap"]);
  });

  test("켤 때는 확인용 진동이 한 번 나고 끌 때는 나지 않는다", async () => {
    const v = await setup();
    click("진동 끄기");
    expect(v.calls).toEqual([]);
    click("진동 켜기");
    expect(v.calls).toEqual(["enable"]);
    expect(localStorage.length).toBe(0);
  });

  test("끈 상태로 기억되어 있으면 처음부터 꺼져 있고 울리지 않는다", async () => {
    localStorage.setItem("vibration-off", "1");
    const v = await setup();
    expect(screen.getByText("진동 꺼짐")).toBeInTheDocument();
    click("게임 시작");
    click("도장");
    for (let i = 0; i < 31; i++) wait(1_000);
    expect(v.calls).toEqual([]);
  });

  test("플레이 화면에도 같은 버튼이 있고 한 판 중에 끄면 바로 적용된다", async () => {
    const v = await setup();
    click("게임 시작");
    expect(screen.getByText("진동 켜짐")).toBeInTheDocument();
    click("진동 끄기");
    v.clear();
    click("도장");
    for (let i = 0; i < 31; i++) wait(1_000);
    expect(v.calls).toEqual([]);
    expect(screen.getByText("30초 종료")).toBeInTheDocument();
  });

  test("바꾸지 않고 한 판을 해도 브라우저에는 아무것도 저장되지 않는다", async () => {
    await setup();
    click("게임 시작");
    click("도장");
    for (let i = 0; i < 31; i++) wait(1_000);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

describe("진동을 낼 수 없는 기기", () => {
  test("버튼도 상태 글도 없고 효과음 버튼과 게임은 그대로다", async () => {
    await setup(false);
    expect(screen.queryByText(/진동/)).toBeNull();
    expect(screen.getByText("효과음 켜짐")).toBeInTheDocument();
    click("게임 시작");
    expect(screen.queryByText(/진동/)).toBeNull();
    click("도장");
    for (let i = 0; i < 31; i++) wait(1_000);
    expect(screen.getByText("30초 종료")).toBeInTheDocument();
  });
});
