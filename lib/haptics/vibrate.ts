import type { HapticName, Haptics } from "@/lib/haptics/types";

type Nav = { vibrate?: (pattern: number | number[]) => boolean };

// 길이(ms). 홀수 번째는 울림, 짝수 번째는 쉼이다.
const PATTERNS: Record<HapticName, number | number[]> = {
  tap: 15,
  bad: [70, 50, 70],
  end: 200,
  enable: 15,
};

// 웹 진동(Vibration API)을 감싼다. 지원하지 않거나 실패해도 조용히 넘어간다.
export function createHaptics(nav: Nav | undefined = defaultNav()): Haptics {
  return {
    supported: () => typeof nav?.vibrate === "function",
    vibrate(name) {
      try {
        if (typeof document !== "undefined" && document.hidden) return;
        nav?.vibrate?.(PATTERNS[name]);
      } catch {
        // 진동은 보조 수단이다.
      }
    },
  };
}

function defaultNav(): Nav | undefined {
  return typeof navigator === "undefined" ? undefined : (navigator as Nav);
}
