export type HapticName = "tap" | "bad" | "end" | "enable";

export type Haptics = {
  // 이 기기에서 진동을 낼 수 있는지. 브라우저에서만 의미가 있다.
  supported(): boolean;
  vibrate(name: HapticName): void;
};
