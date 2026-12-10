import { afterEach, describe, expect, test, vi } from "vitest";

import { readVibrationOn, writeVibrationOn } from "@/lib/haptics/preference";
import { createHaptics } from "@/lib/haptics/vibrate";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("진동 호출", () => {
  test("지원하지 않는 기기에서는 지원 안 함으로 보이고 호출해도 오류가 없다", () => {
    const h = createHaptics({});
    expect(h.supported()).toBe(false);
    expect(() => h.vibrate("tap")).not.toThrow();
  });

  test("도장은 짧게, 시말서는 길게 두 번, 종료는 길게 한 번 울린다", () => {
    const vibrate = vi.fn<(p: number | number[]) => boolean>(() => true);
    const h = createHaptics({ vibrate });
    expect(h.supported()).toBe(true);
    h.vibrate("tap");
    h.vibrate("bad");
    h.vibrate("end");
    const [tap, bad, end] = vibrate.mock.calls.map((c) => c[0] as unknown);
    expect(tap).toBeLessThan(30);
    expect(bad).toHaveLength(3);
    expect(Math.max(...(bad as number[]))).toBeGreaterThan(tap as number);
    expect(end).toBeGreaterThan(Math.max(...(bad as number[])));
  });

  test("브라우저가 막아 오류를 던져도 게임을 막지 않는다", () => {
    const h = createHaptics({
      vibrate: () => {
        throw new Error("blocked");
      },
    });
    expect(() => h.vibrate("bad")).not.toThrow();
  });

  test("화면이 가려져 있으면 울리지 않는다", () => {
    const vibrate = vi.fn<(p: number | number[]) => boolean>(() => true);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    createHaptics({ vibrate }).vibrate("tap");
    expect(vibrate).not.toHaveBeenCalled();
  });
});

describe("진동 켜기·끄기 선택", () => {
  test("아무것도 저장하지 않았으면 켜져 있고 저장소에는 아무것도 없다", () => {
    expect(readVibrationOn()).toBe(true);
    expect(localStorage.length).toBe(0);
  });

  test("끄면 기억하고 다시 켜면 기록을 지우며, 효과음 선택과 서로 독립이다", () => {
    writeVibrationOn(false);
    expect(readVibrationOn()).toBe(false);
    expect(localStorage.getItem("sound-off")).toBeNull();
    writeVibrationOn(true);
    expect(localStorage.length).toBe(0);
  });

  test("저장소를 쓸 수 없어도 오류 없이 켜짐으로 본다", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readVibrationOn()).toBe(true);
    expect(() => writeVibrationOn(false)).not.toThrow();
  });
});
