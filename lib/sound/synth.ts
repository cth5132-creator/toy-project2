import type { SoundName, SoundPlayer } from "@/lib/sound/types";

type Context = AudioContext;

const TICK_HZ = 1000;

// 음원 파일 없이 Web Audio로 짧은 소리를 합성한다.
// 어떤 오류도 게임을 막지 않도록 소리는 모두 조용히 실패한다.
export function createSynth(
  makeContext: () => Context | null = defaultContext
): SoundPlayer {
  let ctx: Context | null = null;
  let failed = false;

  function context(): Context | null {
    if (failed) return null;
    try {
      ctx ??= makeContext();
    } catch {
      ctx = null;
    }
    if (!ctx) failed = true;
    return ctx;
  }

  function tone(
    c: Context,
    type: OscillatorType,
    from: number,
    to: number,
    at: number,
    duration: number,
    peak: number
  ) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + duration);
    envelope(gain, at, peak, 0.005, duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(at);
    osc.stop(at + duration + 0.05);
  }

  function noise(
    c: Context,
    at: number,
    duration: number,
    peak: number,
    filter: BiquadFilterType,
    from: number,
    to: number
  ) {
    const length = Math.floor(c.sampleRate * duration);
    const buffer = c.createBuffer(1, length, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const source = c.createBufferSource();
    source.buffer = buffer;
    const biquad = c.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.setValueAtTime(from, at);
    biquad.frequency.exponentialRampToValueAtTime(to, at + duration);
    const gain = c.createGain();
    envelope(gain, at, peak, 0.004, duration);
    source.connect(biquad);
    biquad.connect(gain);
    gain.connect(c.destination);
    source.start(at);
    source.stop(at + duration + 0.05);
  }

  function envelope(
    gain: GainNode,
    at: number,
    peak: number,
    attack: number,
    decay: number
  ) {
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  }

  const recipes: Record<SoundName, (c: Context, t: number) => void> = {
    // 낮고 묵직한 타격음
    stamp(c, t) {
      tone(c, "sine", 170, 45, t, 0.16, 0.9);
      noise(c, t, 0.07, 0.5, "lowpass", 1800, 300);
    },
    // 종이를 훑는 듯한 짧은 바람 소리
    reject(c, t) {
      noise(c, t, 0.16, 0.45, "bandpass", 2400, 700);
      tone(c, "triangle", 260, 140, t, 0.08, 0.25);
    },
    // 밝고 짧은 상승 두 음
    good(c, t) {
      tone(c, "triangle", 880, 880, t, 0.09, 0.35);
      tone(c, "triangle", 1320, 1320, t + 0.08, 0.14, 0.35);
    },
    // 낮고 거친 소리
    bad(c, t) {
      tone(c, "sawtooth", 120, 85, t, 0.3, 0.3);
      tone(c, "square", 90, 70, t, 0.3, 0.15);
    },
    // 약한 하강음
    miss(c, t) {
      tone(c, "sine", 440, 220, t, 0.28, 0.25);
    },
    // 짧은 네 음의 상승
    stage(c, t) {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        tone(c, "square", f, f, t + i * 0.07, 0.1, 0.12)
      );
    },
    // 마무리 두 음
    end(c, t) {
      tone(c, "triangle", 392, 392, t, 0.25, 0.35);
      tone(c, "triangle", 261.63, 261.63, t + 0.22, 0.5, 0.4);
    },
    // 짧은 팡파르
    record(c, t) {
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) =>
        tone(c, "triangle", f, f, t + i * 0.09, i > 3 ? 0.35 : 0.14, 0.3)
      );
      tone(c, "sine", 2093, 2093, t + 0.45, 0.4, 0.12);
    },
    // 소리를 켰다는 확인음. 정답음과 같다.
    enable(c, t) {
      recipes.good(c, t);
    },
  };

  function resume(c: Context) {
    if (c.state === "suspended") void c.resume?.()?.catch?.(() => {});
  }

  return {
    unlock() {
      const c = context();
      if (c) resume(c);
    },
    play(name, delaySec = 0) {
      const c = context();
      if (!c) return;
      try {
        resume(c);
        recipes[name](c, c.currentTime + delaySec);
      } catch {
        // 소리는 보조 수단이다.
      }
    },
    tick(high) {
      const c = context();
      if (!c) return;
      try {
        resume(c);
        const hz = high ? TICK_HZ * 2 : TICK_HZ;
        tone(c, "square", hz, hz, c.currentTime, 0.035, 0.12);
      } catch {
        // 소리는 보조 수단이다.
      }
    },
  };
}

function defaultContext(): Context | null {
  const Ctor =
    typeof window === "undefined"
      ? undefined
      : window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
  return Ctor ? new Ctor() : null;
}
