import { createSharer, type Sharer } from "@/lib/share/share";

let sharer: Sharer | null = null;

// 브라우저에서만 호출한다. 처음 부를 때 한 번만 만든다.
export function getBrowserSharer(): Sharer {
  return (sharer ??= createSharer());
}
