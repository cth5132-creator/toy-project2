import { describe, expect, test, vi } from "vitest";

import type { Result } from "@/lib/game/round";
import { createSharer, shareText } from "@/lib/share/share";

const base: Result = {
  reason: "time",
  score: 245,
  accuracy: 86,
  correct: 12,
  handled: 14,
  strikes: 2,
  missed: 1,
};

describe("공유 문구", () => {
  test("점수, 정확도, 올바른 처리 장수와 주소를 담는다", () => {
    const text = shareText(base, "https://example.com/");
    expect(text).toContain("245점");
    expect(text).toContain("정확도 86%");
    expect(text).toContain("올바른 처리 12 / 14장");
    expect(text).toContain("https://example.com/");
  });

  test("정확도가 없는 판에서는 정확도를 뺀다", () => {
    const text = shareText({ ...base, accuracy: null, correct: 0, handled: 0 }, "https://x/");
    expect(text).not.toContain("정확도");
    expect(text).toContain("올바른 처리 0 / 0장");
  });

  test("시말서 3장으로 끝난 판과 30초가 지나 끝난 판의 문구가 다르다", () => {
    const strikes = shareText({ ...base, reason: "strikes", strikes: 3 }, "https://x/");
    expect(strikes).toContain("시말서 3장");
    expect(shareText(base, "https://x/")).not.toContain("시말서");
  });

  test("닉네임이나 순위, 저장 상태는 문구에 없다", () => {
    const text = shareText(base, "https://x/");
    expect(text).not.toMatch(/위|저장|닉네임/);
  });
});

describe("공유 동작", () => {
  test("공유 시트도 복사도 없으면 쓸 수 없고 실패로 돌아온다", async () => {
    const s = createSharer({});
    expect(s.available()).toBe(false);
    expect(await s.share("문구")).toBe("failed");
  });

  test("공유 시트가 있으면 시트에 문구를 넘긴다", async () => {
    const share = vi.fn<(d: { text: string }) => Promise<void>>(async () => {});
    const s = createSharer({ share });
    expect(s.available()).toBe(true);
    expect(await s.share("문구")).toBe("shared");
    expect(share).toHaveBeenCalledWith({ text: "문구" });
  });

  test("시트에서 취소하면 오류 없이 취소로 돌아오고 복사하지 않는다", async () => {
    const writeText = vi.fn(async () => {});
    const s = createSharer({
      share: async () => {
        throw new DOMException("cancel", "AbortError");
      },
      clipboard: { writeText },
    });
    expect(await s.share("문구")).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  test("시트가 없고 복사가 되면 문구를 복사한다", async () => {
    const writeText = vi.fn<(t: string) => Promise<void>>(async () => {});
    const s = createSharer({ clipboard: { writeText } });
    expect(s.available()).toBe(true);
    expect(await s.share("문구")).toBe("copied");
    expect(writeText).toHaveBeenCalledWith("문구");
  });

  test("시트가 오류로 실패하면 복사로 넘어가고, 복사도 막히면 실패로 둔다", async () => {
    const writeText = vi.fn<(t: string) => Promise<void>>(async () => {});
    const failing = async () => {
      throw new Error("denied");
    };
    expect(await createSharer({ share: failing, clipboard: { writeText } }).share("문구")).toBe(
      "copied"
    );
    expect(
      await createSharer({
        share: failing,
        clipboard: { writeText: async () => Promise.reject(new Error("blocked")) },
      }).share("문구")
    ).toBe("failed");
  });
});
