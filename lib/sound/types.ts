export type SoundName =
  | "stamp"
  | "reject"
  | "good"
  | "bad"
  | "miss"
  | "stage"
  | "end"
  | "record"
  | "enable";

export type SoundPlayer = {
  // 사용자 입력 안에서 불러 소리를 낼 준비를 한다.
  unlock(): void;
  // delaySec 뒤에 소리를 낸다. 낼 수 없는 환경에서는 아무 일도 하지 않는다.
  play(name: SoundName, delaySec?: number): void;
  // 남은 시간이 줄어들 때의 째깍 소리. high면 한 옥타브 높다.
  tick(high: boolean): void;
};
