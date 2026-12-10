export type SignUpInput = { email: string; password: string; nickname: string };

export type SignUpResult =
  | { ok: true }
  | { ok: false; reason: "email-taken" | "nickname-taken" | "nickname-forbidden" | "unknown" };

export type SignInResult =
  | { ok: true }
  | { ok: false; reason: "invalid" | "unknown" };

export type ChangeNicknameResult =
  | { ok: true; nickname: string }
  | {
      ok: false;
      reason: "invalid" | "same" | "taken" | "forbidden" | "unknown";
    };

export type AuthState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "signedIn"; nickname: string }
  // 설정이 없거나 서비스를 만들 수 없을 때. 로그인 없이 게임만 할 수 있다.
  | { status: "unavailable" };

export type AuthService = {
  watch(listener: (state: AuthState) => void): () => void;
  signIn(email: string, password: string): Promise<SignInResult>;
  signUp(input: SignUpInput): Promise<SignUpResult>;
  changeNickname(nickname: string): Promise<ChangeNicknameResult>;
  signOut(): Promise<void>;
};
