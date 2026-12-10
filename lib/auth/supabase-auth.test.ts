import { describe, expect, test, vi } from "vitest";

import { createSupabaseAuth } from "@/lib/auth/supabase-auth";
import type { AuthState } from "@/lib/auth/types";

type Err = { code?: string; message: string } | null;
type Session = { user: { id: string } } | null;

function fakeClient(opts: {
  check?: string;
  change?: string | { error: Err };
  signUp?: { error: Err };
  signIn?: { error: Err };
  nickname?: string | null;
}) {
  const calls: string[] = [];
  let listener: ((event: string, session: Session) => void) | null = null;
  const client = {
    rpc: vi.fn(async (name: string, args: unknown) => {
      calls.push(`rpc:${name}:${JSON.stringify(args)}`);
      if (name === "change_nickname") {
        const c = opts.change ?? "ok";
        return typeof c === "string"
          ? { data: c, error: null }
          : { data: null, error: c.error };
      }
      return { data: opts.check ?? "ok", error: null };
    }),
    auth: {
      signUp: vi.fn(async (args: unknown) => {
        calls.push(`signUp:${JSON.stringify(args)}`);
        return { data: {}, error: opts.signUp?.error ?? null };
      }),
      signInWithPassword: vi.fn(async (args: unknown) => {
        calls.push(`signIn:${JSON.stringify(args)}`);
        return { data: {}, error: opts.signIn?.error ?? null };
      }),
      signOut: vi.fn(async () => {
        calls.push("signOut");
        return { error: null };
      }),
      onAuthStateChange: vi.fn((cb: (event: string, session: Session) => void) => {
        listener = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
    },
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data:
              opts.nickname === null
                ? null
                : { nickname: opts.nickname ?? "도장왕" },
            error: null,
          }),
        }),
      }),
    })),
  };
  return {
    client,
    calls,
    emit: (event: string, session: Session) => listener?.(event, session),
  };
}

const newcomer = {
  email: "a@example.com",
  password: "12345678",
  nickname: "새닉네임",
};

describe("가입", () => {
  test("닉네임을 쓰고 있으면 가입을 시도하지 않고 닉네임 중복을 알린다", async () => {
    const { client } = fakeClient({ check: "taken" });
    const result = await createSupabaseAuth(client).signUp(newcomer);
    expect(result).toEqual({ ok: false, reason: "nickname-taken" });
    expect(client.auth.signUp).not.toHaveBeenCalled();
  });

  test("닉네임에 금칙어가 있으면 가입을 시도하지 않고 중복과 구별해 알린다", async () => {
    const { client } = fakeClient({ check: "forbidden" });
    const result = await createSupabaseAuth(client).signUp(newcomer);
    expect(result).toEqual({ ok: false, reason: "nickname-forbidden" });
    expect(client.auth.signUp).not.toHaveBeenCalled();
  });

  test("닉네임은 앞뒤 공백을 뺀 값으로 확인하고 가입 데이터에 담는다", async () => {
    const { client, calls } = fakeClient({});
    const result = await createSupabaseAuth(client).signUp({
      ...newcomer,
      nickname: "  새닉네임 ",
    });
    expect(result).toEqual({ ok: true });
    expect(calls[0]).toBe('rpc:nickname_check:{"candidate":"새닉네임"}');
    expect(calls[1]).toBe(
      'signUp:{"email":"a@example.com","password":"12345678","options":{"data":{"nickname":"새닉네임"}}}'
    );
  });

  test("이미 가입된 이메일이면 이메일 중복을 알린다", async () => {
    const { client } = fakeClient({
      signUp: {
        error: { code: "user_already_exists", message: "User already registered" },
      },
    });
    const result = await createSupabaseAuth(client).signUp(newcomer);
    expect(result).toEqual({ ok: false, reason: "email-taken" });
  });

  test("동시에 같은 닉네임이 가입되어 서버가 거절하면 닉네임 중복을 알린다", async () => {
    const { client } = fakeClient({
      signUp: {
        error: {
          code: "unexpected_failure",
          message: "Database error saving new user",
        },
      },
    });
    const result = await createSupabaseAuth(client).signUp(newcomer);
    expect(result).toEqual({ ok: false, reason: "nickname-taken" });
  });

  test("그 밖의 오류는 알 수 없는 오류로 알린다", async () => {
    const { client } = fakeClient({
      signUp: { error: { code: "over_request_rate_limit", message: "rate" } },
    });
    const result = await createSupabaseAuth(client).signUp(newcomer);
    expect(result).toEqual({ ok: false, reason: "unknown" });
  });
});

describe("닉네임 변경", () => {
  test("앞뒤 공백을 뺀 닉네임으로 change_nickname을 부르고 새 닉네임을 돌려준다", async () => {
    const { client, calls } = fakeClient({ change: "ok" });
    const result = await createSupabaseAuth(client).changeNickname("  새이름 ");
    expect(result).toEqual({ ok: true, nickname: "새이름" });
    expect(calls).toContain('rpc:change_nickname:{"p_nickname":"새이름"}');
  });

  test.each(["invalid", "same", "taken", "forbidden"] as const)(
    "서버가 %s로 답하면 같은 이유로 알린다",
    async (reason) => {
      const { client } = fakeClient({ change: reason });
      expect(await createSupabaseAuth(client).changeNickname("새이름")).toEqual({
        ok: false,
        reason,
      });
    }
  );

  test("요청이 실패하거나 알 수 없는 답이 오면 알 수 없는 오류로 알린다", async () => {
    const failed = fakeClient({ change: { error: { message: "net" } } });
    expect(await createSupabaseAuth(failed.client).changeNickname("새이름")).toEqual({
      ok: false,
      reason: "unknown",
    });
    const odd = fakeClient({ change: "???" });
    expect(await createSupabaseAuth(odd.client).changeNickname("새이름")).toEqual({
      ok: false,
      reason: "unknown",
    });
  });
});

describe("로그인과 로그아웃", () => {
  test("올바른 이메일과 비밀번호면 로그인된다", async () => {
    const { client } = fakeClient({});
    expect(
      await createSupabaseAuth(client).signIn("a@example.com", "12345678")
    ).toEqual({ ok: true });
  });

  test("맞지 않는 정보는 이메일 존재 여부를 구분하지 않고 invalid로 알린다", async () => {
    const { client } = fakeClient({
      signIn: {
        error: { code: "invalid_credentials", message: "Invalid login credentials" },
      },
    });
    expect(await createSupabaseAuth(client).signIn("a@example.com", "x")).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  test("로그아웃은 Supabase 세션을 끝낸다", async () => {
    const { client, calls } = fakeClient({});
    await createSupabaseAuth(client).signOut();
    expect(calls).toContain("signOut");
  });
});

describe("로그인 상태 감시", () => {
  async function watchAfter(
    opts: Parameters<typeof fakeClient>[0],
    event: string,
    session: Session
  ) {
    vi.useFakeTimers();
    const { client, emit } = fakeClient(opts);
    const states: AuthState[] = [];
    createSupabaseAuth(client).watch((s) => states.push(s));
    emit(event, session);
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    return states;
  }

  test("세션이 있으면 프로필의 닉네임과 함께 로그인 상태가 된다", async () => {
    const states = await watchAfter({ nickname: "도장왕" }, "INITIAL_SESSION", {
      user: { id: "u1" },
    });
    expect(states.at(-1)).toEqual({ status: "signedIn", nickname: "도장왕" });
  });

  test("세션이 없으면 로그아웃 상태가 된다", async () => {
    const states = await watchAfter({}, "INITIAL_SESSION", null);
    expect(states.at(-1)).toEqual({ status: "signedOut" });
  });

  test("세션은 있지만 프로필을 읽지 못하면 로그아웃 상태로 본다", async () => {
    const states = await watchAfter({ nickname: null }, "SIGNED_IN", {
      user: { id: "u1" },
    });
    expect(states.at(-1)).toEqual({ status: "signedOut" });
  });
});
