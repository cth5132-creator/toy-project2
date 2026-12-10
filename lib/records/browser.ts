import { createBrowserClient } from "@supabase/ssr";

import {
  createSupabaseRecords,
  type RecordsBackend,
} from "@/lib/records/supabase-records";
import type { RecordsService } from "@/lib/records/types";

let service: RecordsService | null = null;

// 브라우저에서만 호출한다. 처음 부를 때 한 번만 클라이언트를 만든다.
export function getBrowserRecords(): RecordsService {
  if (!service) {
    const client = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
    );
    service = createSupabaseRecords(client as unknown as RecordsBackend);
  }
  return service;
}
