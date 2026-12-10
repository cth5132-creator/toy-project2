import type { Haptics } from "@/lib/haptics/types";
import { createHaptics } from "@/lib/haptics/vibrate";

let haptics: Haptics | null = null;

// 브라우저에서만 호출한다. 처음 부를 때 한 번만 만든다.
export function getBrowserHaptics(): Haptics {
  return (haptics ??= createHaptics());
}
