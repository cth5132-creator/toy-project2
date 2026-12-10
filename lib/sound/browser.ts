import { createSynth } from "@/lib/sound/synth";
import type { SoundPlayer } from "@/lib/sound/types";

let player: SoundPlayer | null = null;

// 브라우저에서만 호출한다. 처음 부를 때 한 번만 만든다.
export function getBrowserSound(): SoundPlayer {
  return (player ??= createSynth());
}
