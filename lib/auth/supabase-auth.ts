import type {
  AuthService,
  ChangeNicknameResult,
  AuthState,
  SignInResult,
  SignUpInput,
  SignUpResult,
} from "@/lib/auth/types";

type AuthError = { code?: string; message: string } | null;
type Session = { user: { id: string } } | null;

// 이 모듈이 쓰는 Supabase 클라이언트의 부분만 적는다.
export type AuthBackend = {
  rpc(
    name: "nickname_check",
    args: { candidate: string }
  ): PromiseLike<{ data: string | null; error: AuthError }>;
  rpc(
    name: "change_nickname",
    args: { p_nickname: string }
  ): PromiseLike<{ data: string | null; error: AuthError }>;
  auth: {
    signUp(args: {
      email: string;
      password: string;
      options: { data: { nickname: string } };
    }): PromiseLike<{ error: AuthError }>;
    signInWithPassword(args: {
      email: string;
      password: string;
    }): PromiseLike<{ error: AuthError }>;
    signOut(): PromiseLike<unknown>;
    onAuthStateChange(
      callback: (event: string, session: Session) => void
    ): { data: { subscription: { unsubscribe(): void } } };
  };
  from(table: "profiles"): {
    select(columns: "nickname"): {
      eq(
        column: "id",
        value: string
      ): {
        maybeSingle(): PromiseLike<{
          data: { nickname: string } | null;
          error: AuthError;
        }>;
      };
    };
  };
};

export function createSupabaseAuth(client: AuthBackend): AuthService {
  return {
    watch(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        // 콜백 안에서 곧바로 Supabase를 부르면 막힐 수 있어 다음 틱으로 넘긴다.
        setTimeout(async () => {
          listener(await resolveState(client, session));
        }, 0);
      });
      return () => data.subscription.unsubscribe();
    },

    async signIn(email, password): Promise<SignInResult> {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (!error) return { ok: true };
      return {
        ok: false,
        reason: error.code === "invalid_credentials" ? "invalid" : "unknown",
      };
    },

    async signUp(input: SignUpInput): Promise<SignUpResult> {
      const nickname = input.nickname.trim();
      const check = await client.rpc("nickname_check", {
        candidate: nickname,
      });
      if (check.error) return { ok: false, reason: "unknown" };
      if (check.data === "forbidden") {
        return { ok: false, reason: "nickname-forbidden" };
      }
      if (check.data === "taken") return { ok: false, reason: "nickname-taken" };

      const { error } = await client.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: { data: { nickname } },
      });
      if (!error) return { ok: true };
      if (error.code === "user_already_exists") {
        return { ok: false, reason: "email-taken" };
      }
      // 확인 직후 같은 닉네임으로 다른 가입이 먼저 끝나면 가입 트리거가 거절한다.
      if (/Database error saving new user/i.test(error.message)) {
        return { ok: false, reason: "nickname-taken" };
      }
      return { ok: false, reason: "unknown" };
    },

    async changeNickname(input): Promise<ChangeNicknameResult> {
      const nickname = input.trim();
      const { data, error } = await client.rpc("change_nickname", {
        p_nickname: nickname,
      });
      if (error) return { ok: false, reason: "unknown" };
      if (data === "ok") return { ok: true, nickname };
      if (
        data === "invalid" ||
        data === "same" ||
        data === "taken" ||
        data === "forbidden"
      ) {
        return { ok: false, reason: data };
      }
      return { ok: false, reason: "unknown" };
    },

    async signOut() {
      await client.auth.signOut();
    },
  };
}

async function resolveState(
  client: AuthBackend,
  session: Session
): Promise<AuthState> {
  if (!session) return { status: "signedOut" };
  const { data } = await client
    .from("profiles")
    .select("nickname")
    .eq("id", session.user.id)
    .maybeSingle();
  return data
    ? { status: "signedIn", nickname: data.nickname }
    : { status: "signedOut" };
}
