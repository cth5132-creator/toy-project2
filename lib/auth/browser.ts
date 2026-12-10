import { createBrowserClient } from "@supabase/ssr";

import { createSupabaseAuth, type AuthBackend } from "@/lib/auth/supabase-auth";
import type { AuthService } from "@/lib/auth/types";

let service: AuthService | null = null;

// 브라우저에서만 호출한다. 처음 부를 때 한 번만 클라이언트를 만든다.
export function getBrowserAuth(): AuthService {
  if (!service) {
    const client = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
    );
    service = createSupabaseAuth(client as unknown as AuthBackend);
  }
  return service;
}
