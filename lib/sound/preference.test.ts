import { afterEach, describe, expect, test, vi } from "vitest";

import { readSoundOn, writeSoundOn } from "@/lib/sound/preference";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("소리 켜기·끄기 선택", () => {
  test("아무것도 저장하지 않았으면 켜져 있고 저장소에는 아무것도 없다", () => {
    expect(readSoundOn()).toBe(true);
    expect(localStorage.length).toBe(0);
  });

  test("끄면 기억하고, 다시 켜면 기록을 지운다", () => {
    writeSoundOn(false);
    expect(readSoundOn()).toBe(false);
    writeSoundOn(true);
    expect(readSoundOn()).toBe(true);
    expect(localStorage.length).toBe(0);
  });

  test("저장소를 쓸 수 없어도 오류 없이 켜짐으로 본다", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readSoundOn()).toBe(true);
    expect(() => writeSoundOn(false)).not.toThrow();
  });
});
