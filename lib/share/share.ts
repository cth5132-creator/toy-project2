import type { Result } from "@/lib/game/round";

export type ShareOutcome = "shared" | "copied" | "cancelled" | "failed";

export type Sharer = {
  // 공유 시트나 복사 중 하나라도 쓸 수 있는지. 브라우저에서만 의미가 있다.
  available(): boolean;
  share(text: string): Promise<ShareOutcome>;
};

type Nav = {
  share?: (data: { text: string }) => Promise<void>;
  clipboard?: { writeText?: (text: string) => Promise<void> };
};

// 닉네임, 이메일, 순위, 저장 상태는 넣지 않는다. 점수와 정확도만 담는다.
export function shareText(result: Result, url: string): string {
  const parts = [
    result.accuracy === null ? null : `정확도 ${result.accuracy}%`,
    `올바른 처리 ${result.correct} / ${result.handled}장`,
  ].filter(Boolean);
  const ended =
    result.reason === "strikes"
      ? "시말서 3장으로 끝났어요"
      : "30초 동안 결재했어요";
  return `결재 도장 찍기 ${result.score}점! ${ended} (${parts.join(" · ")})\n${url}`;
}

export function createSharer(nav: Nav | undefined = defaultNav()): Sharer {
  const canCopy = () => typeof nav?.clipboard?.writeText === "function";
  const canShare = () => typeof nav?.share === "function";
  return {
    available: () => canShare() || canCopy(),
    async share(text) {
      if (canShare()) {
        try {
          await nav!.share!({ text });
          return "shared";
        } catch (e) {
          // 시트에서 취소한 것은 오류가 아니다.
          if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
        }
      }
      if (canCopy()) {
        try {
          await nav!.clipboard!.writeText!(text);
          return "copied";
        } catch {
          // 복사도 막히면 조용히 실패로 둔다.
        }
      }
      return "failed";
    },
  };
}

function defaultNav(): Nav | undefined {
  return typeof navigator === "undefined" ? undefined : (navigator as Nav);
}
