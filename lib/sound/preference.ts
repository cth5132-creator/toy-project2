const KEY = "sound-off";

// 소리를 끈 사람만 기록을 남긴다. 켜 둔 채 쓰는 사람의 브라우저에는 아무것도 저장하지 않는다.
export function readSoundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "1";
  } catch {
    return true;
  }
}

export function writeSoundOn(on: boolean): void {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "1");
  } catch {
    // 저장할 수 없어도 소리 켜기·끄기는 이번 접속 동안 동작한다.
  }
}
