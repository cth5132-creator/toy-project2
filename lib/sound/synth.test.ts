import { describe, expect, test, vi } from "vitest";

import { createSynth } from "@/lib/sound/synth";

function fakeContext(state: "running" | "suspended" = "running") {
  const frequencies: number[] = [];
  const started: number[] = [];
  const param = () => ({
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const node = () => ({ connect: vi.fn(), start: vi.fn((t: number) => started.push(t)), stop: vi.fn() });
  const ctx = {
    state,
    currentTime: 10,
    sampleRate: 8000,
    destination: {},
    resume: vi.fn(async () => {}),
    createOscillator: vi.fn(() => {
      const p = param();
      p.setValueAtTime.mockImplementation((f: number) => frequencies.push(f));
      return { ...node(), type: "sine", frequency: p };
    }),
    createGain: vi.fn(() => ({ ...node(), gain: param() })),
    createBuffer: vi.fn((_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) })),
    createBufferSource: vi.fn(() => ({ ...node(), buffer: null })),
    createBiquadFilter: vi.fn(() => ({ ...node(), type: "lowpass", frequency: param() })),
  };
  return { ctx: ctx as unknown as AudioContext, raw: ctx, frequencies, started };
}

describe("소리 합성", () => {
  test("효과음마다 소리를 만들어 낸다", () => {
    const { ctx, raw } = fakeContext();
    const synth = createSynth(() => ctx);
    for (const name of ["stamp", "reject", "good", "bad", "miss", "stage", "end", "record", "enable"] as const) {
      raw.createOscillator.mockClear();
      raw.createBufferSource.mockClear();
      synth.play(name);
      expect(raw.createOscillator.mock.calls.length + raw.createBufferSource.mock.calls.length).toBeGreaterThan(0);
    }
  });

  test("도장은 낮은 타격음이고 반려는 노이즈를 훑는 소리라 서로 다르다", () => {
    const stamp = fakeContext();
    createSynth(() => stamp.ctx).play("stamp");
    const reject = fakeContext();
    createSynth(() => reject.ctx).play("reject");
    expect(stamp.frequencies[0]).toBeLessThan(reject.frequencies[0]);
  });

  test("지연을 주면 그만큼 뒤에 시작한다", () => {
    const { ctx, started } = fakeContext();
    createSynth(() => ctx).play("good", 0.09);
    expect(Math.min(...started)).toBeCloseTo(10.09);
  });

  test("째깍 소리는 높은 음이 한 옥타브 높다", () => {
    const low = fakeContext();
    createSynth(() => low.ctx).tick(false);
    const high = fakeContext();
    createSynth(() => high.ctx).tick(true);
    expect(high.frequencies[0]).toBe(low.frequencies[0] * 2);
  });

  test("멈춘 오디오는 준비할 때 다시 깨운다", () => {
    const { ctx, raw } = fakeContext("suspended");
    createSynth(() => ctx).unlock();
    expect(raw.resume).toHaveBeenCalled();
  });

  test("오디오를 쓸 수 없는 환경에서도 오류 없이 아무 일도 하지 않는다", () => {
    const none = createSynth(() => null);
    expect(() => {
      none.unlock();
      none.play("stamp");
      none.tick(true);
    }).not.toThrow();
    const broken = createSynth(() => {
      throw new Error("no audio");
    });
    expect(() => broken.play("good")).not.toThrow();
  });

  test("소리를 만드는 중 오류가 나도 게임을 막지 않는다", () => {
    const { ctx, raw } = fakeContext();
    raw.createOscillator.mockImplementation(() => {
      throw new Error("boom");
    });
    const synth = createSynth(() => ctx);
    expect(() => {
      synth.play("good");
      synth.tick(false);
    }).not.toThrow();
  });
});
