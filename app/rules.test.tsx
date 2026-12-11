import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GuestGame } from "@/components/game/guest-game";

function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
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
const ruleTexts = () =>
  [...screen.getByRole("heading", { name: "결재 규정" }).parentElement!.querySelectorAll("li")].map(
    (li) => li.textContent
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 11, 12, 0, 0));
});
afterEach(() => vi.useRealTimers());

describe("한 판마다 달라지는 결재 규정", () => {
  test("[한 판 더]를 누를 때마다 규정이 새로 뽑혀 판마다 다른 조합이 나온다", () => {
    render(<GuestGame random={seeded(4)} />);
    const seen = new Set<string>();
    click("게임 시작");
    for (let round = 0; round < 6; round++) {
      // 4단계까지 가면 규정 4개가 모두 보인다.
      wait(23_000);
      const rules = ruleTexts();
      expect(rules).toHaveLength(4);
      seen.add(rules.join("|"));
      wait(8_000);
      click("한 판 더");
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  test("한 판 안에서는 단계가 올라도 앞서 보인 규정이 그대로이고 하나씩만 늘어난다", () => {
    render(<GuestGame random={seeded(8)} />);
    click("게임 시작");
    const first = ruleTexts();
    expect(first).toHaveLength(1);
    wait(7_600);
    const second = ruleTexts();
    expect(second).toHaveLength(2);
    expect(second[0]).toBe(first[0]);
  });

  test("서류에는 이번 판에 뽑힌 규정을 판단하는 값만 새 항목으로 보인다", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { unmount } = render(<GuestGame random={seeded(seed)} />);
      click("게임 시작");
      wait(23_000);
      const rules = ruleTexts().join("|");
      const article = screen.getByRole("article");
      const has = (label: string) => article.textContent!.includes(label);
      expect(has("문서번호")).toBe(rules.includes("문서번호가 있어야"));
      expect(has("첨부")).toBe(rules.includes("첨부 서류가 1건"));
      expect(has("팀장 확인")).toBe(rules.includes("팀장 확인이 있어야"));
      unmount();
    }
  });
});
