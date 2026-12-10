import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GuestGame } from "@/components/game/guest-game";
import type {
  AuthService,
  ChangeNicknameResult,
  AuthState,
  SignInResult,
  SignUpInput,
  SignUpResult,
} from "@/lib/auth/types";

const NORMAL = () => 0.99;

function fakeAuth(
  initial: AuthState = { status: "signedOut" },
  overrides: {
    signIn?: SignInResult;
    signUp?: SignUpResult;
    change?: ChangeNicknameResult;
  } = {}
) {
  let listener: ((s: AuthState) => void) | null = null;
  const set = (s: AuthState) => act(() => listener?.(s));
  const signUp = vi.fn(async (input: SignUpInput): Promise<SignUpResult> => {
    const result = overrides.signUp ?? { ok: true };
    if (result.ok) set({ status: "signedIn", nickname: input.nickname.trim() });
    return result;
  });
  const service: AuthService = {
    watch(l) {
      listener = l;
      l(initial);
      return () => {};
    },
    signIn: vi.fn(async (): Promise<SignInResult> => {
      const result = overrides.signIn ?? { ok: true };
      if (result.ok) set({ status: "signedIn", nickname: "도장왕" });
      return result;
    }),
    signUp,
    changeNickname: vi.fn(async (nickname: string): Promise<ChangeNicknameResult> => {
      return overrides.change ?? { ok: true, nickname: nickname.trim() };
    }),
    signOut: vi.fn(async () => {
      set({ status: "signedOut" });
    }),
  };
  return service;
}

function button(name: string) {
  return screen.getByRole("button", { name });
}
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
async function submit(name: string) {
  await act(async () => {
    fireEvent.click(button(name));
  });
}
function reachResult() {
  fireEvent.click(button("게임 시작"));
  for (let i = 0; i < 3; i++) {
    fireEvent.click(button("반려"));
    act(() => {
      vi.advanceTimersByTime(800);
    });
  }
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 11, 10, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("시작 화면의 계정 표시", () => {
  test("로그인하지 않았으면 로그인 버튼이 보이고 로그아웃은 보이지 않는다", () => {
    render(<GuestGame random={NORMAL} auth={fakeAuth()} />);
    expect(button("로그인")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "로그아웃" })).toBeNull();
    expect(button("게임 시작")).toBeInTheDocument();
  });

  test("로그인한 상태면 닉네임과 로그아웃이 보이고 로그인 버튼은 보이지 않는다", () => {
    render(
      <GuestGame
        random={NORMAL}
        auth={fakeAuth({ status: "signedIn", nickname: "도장왕" })}
      />
    );
    expect(screen.getByText("도장왕")).toBeInTheDocument();
    expect(button("로그아웃")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "로그인" })).toBeNull();
  });

  test("로그아웃을 누르면 로그인하지 않은 시작 화면이 된다", async () => {
    const auth = fakeAuth({ status: "signedIn", nickname: "도장왕" });
    render(<GuestGame random={NORMAL} auth={auth} />);
    await submit("로그아웃");
    expect(auth.signOut).toHaveBeenCalled();
    expect(button("로그인")).toBeInTheDocument();
    expect(screen.queryByText("도장왕")).toBeNull();
  });

  test("상태를 아직 모르는 동안에는 로그인 버튼도 로그아웃 버튼도 보이지 않는다", () => {
    render(<GuestGame random={NORMAL} auth={fakeAuth({ status: "loading" })} />);
    expect(screen.queryByRole("button", { name: "로그인" })).toBeNull();
    expect(screen.queryByRole("button", { name: "로그아웃" })).toBeNull();
    expect(button("게임 시작")).toBeInTheDocument();
  });
});

describe("로그인을 쓸 수 없을 때", () => {
  function brokenAuth(): AuthService {
    return {
      watch() {
        throw new Error("Supabase 설정이 없습니다");
      },
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    } as unknown as AuthService;
  }

  test("로그인 서비스를 만들 수 없어도 시작 화면과 한 판 플레이는 그대로 동작한다", async () => {
    render(<GuestGame random={NORMAL} auth={brokenAuth()} />);
    await act(async () => {});
    expect(button("게임 시작")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "로그인" })).toBeNull();
    reachResult();
    expect(screen.getByText("시말서 3장 — 즉시 종료")).toBeInTheDocument();
    expect(
      screen.getByText(/로그인하지 않은 플레이는 기록되지 않습니다\./)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "로그인" })).toBeNull();
  });
});

describe("로그인 화면", () => {
  test("로그인 버튼으로 로그인 화면이 열리고 돌아가기로 시작 화면에 돌아간다", () => {
    render(<GuestGame random={NORMAL} auth={fakeAuth()} />);
    fireEvent.click(button("로그인"));
    expect(
      screen.getByRole("heading", { level: 1, name: "로그인" })
    ).toBeInTheDocument();
    expect(screen.getByLabelText("이메일")).toBeInTheDocument();
    expect(screen.getByLabelText("비밀번호")).toHaveAttribute("type", "password");
    expect(button("가입하기")).toBeInTheDocument();
    fireEvent.click(button("← 돌아가기"));
    expect(button("게임 시작")).toBeInTheDocument();
  });

  test("올바른 정보로 로그인하면 시작 화면으로 돌아와 닉네임이 보인다", async () => {
    const auth = fakeAuth();
    render(<GuestGame random={NORMAL} auth={auth} />);
    fireEvent.click(button("로그인"));
    fill("이메일", "park.minsu@example.com");
    fill("비밀번호", "correct-horse");
    await submit("로그인");
    expect(auth.signIn).toHaveBeenCalledWith(
      "park.minsu@example.com",
      "correct-horse"
    );
    expect(button("게임 시작")).toBeInTheDocument();
    expect(screen.getByText("도장왕")).toBeInTheDocument();
  });

  test("맞지 않는 정보면 이메일 존재 여부를 알려 주지 않는 안내만 보인다", async () => {
    render(
      <GuestGame
        random={NORMAL}
        auth={fakeAuth(undefined, { signIn: { ok: false, reason: "invalid" } })}
      />
    );
    fireEvent.click(button("로그인"));
    fill("이메일", "park.minsu@example.com");
    fill("비밀번호", "wrong");
    await submit("로그인");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "이메일 또는 비밀번호가 맞지 않습니다."
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "로그인" })
    ).toBeInTheDocument();
  });

  test("로그인 화면에서 가입하기로 가입 화면에 갈 수 있다", () => {
    render(<GuestGame random={NORMAL} auth={fakeAuth()} />);
    fireEvent.click(button("로그인"));
    fireEvent.click(button("가입하기"));
    expect(
      screen.getByRole("heading", { level: 1, name: "가입하기" })
    ).toBeInTheDocument();
  });
});

describe("가입 화면", () => {
  function openSignup(auth: AuthService) {
    render(<GuestGame random={NORMAL} auth={auth} />);
    fireEvent.click(button("로그인"));
    fireEvent.click(button("가입하기"));
  }
  function fillValid() {
    fill("이메일", "new@example.com");
    fill("비밀번호", "correct-horse");
    fill("닉네임", "새닉네임");
  }

  test("이메일, 비밀번호, 닉네임 입력과 로그인으로 가는 링크가 있고 닉네임은 12자까지만 입력된다", () => {
    openSignup(fakeAuth());
    expect(screen.getByLabelText("이메일")).toBeInTheDocument();
    expect(screen.getByLabelText("비밀번호")).toHaveAttribute("type", "password");
    expect(screen.getByLabelText("닉네임")).toHaveAttribute("maxlength", "12");
    expect(button("가입하고 시작하기")).toBeInTheDocument();
    fireEvent.click(button("로그인"));
    expect(
      screen.getByRole("heading", { level: 1, name: "로그인" })
    ).toBeInTheDocument();
  });

  test("형식이 틀리면 각 입력 아래에 오류가 보이고 가입을 시도하지 않는다", async () => {
    const auth = fakeAuth();
    openSignup(auth);
    fill("이메일", "bad");
    fill("비밀번호", "123");
    fill("닉네임", "가");
    await submit("가입하고 시작하기");
    expect(screen.getByText("이메일 형식이 올바르지 않습니다.")).toBeInTheDocument();
    expect(screen.getByText("비밀번호는 8자 이상이어야 합니다.")).toBeInTheDocument();
    expect(screen.getByText("닉네임은 2~12자로 입력해 주세요.")).toBeInTheDocument();
    expect(screen.getByLabelText("이메일")).toHaveAttribute("aria-invalid", "true");
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  test("이미 가입된 이메일이면 이메일 아래에 안내가 보인다", async () => {
    openSignup(fakeAuth(undefined, { signUp: { ok: false, reason: "email-taken" } }));
    fillValid();
    await submit("가입하고 시작하기");
    expect(
      screen.getByText("이미 가입된 이메일입니다. 로그인해 주세요.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "가입하기" })
    ).toBeInTheDocument();
  });

  test("다른 플레이어가 쓰는 닉네임이면 닉네임 아래에 안내가 보인다", async () => {
    openSignup(fakeAuth(undefined, { signUp: { ok: false, reason: "nickname-taken" } }));
    fillValid();
    await submit("가입하고 시작하기");
    expect(
      screen.getByText("이미 쓰고 있는 닉네임입니다. 다른 이름을 골라 주세요.")
    ).toBeInTheDocument();
  });

  test("알 수 없는 오류면 다시 시도하라는 안내가 보인다", async () => {
    openSignup(fakeAuth(undefined, { signUp: { ok: false, reason: "unknown" } }));
    fillValid();
    await submit("가입하고 시작하기");
    expect(screen.getByRole("alert")).toHaveTextContent("잠시 후 다시 시도해 주세요.");
  });

  test("가입이 성공하면 바로 로그인된 시작 화면으로 돌아와 닉네임이 보인다", async () => {
    const auth = fakeAuth();
    openSignup(auth);
    fill("이메일", "new@example.com");
    fill("비밀번호", "correct-horse");
    fill("닉네임", "  새닉네임 ");
    await submit("가입하고 시작하기");
    expect(auth.signUp).toHaveBeenCalledWith({
      email: "new@example.com",
      password: "correct-horse",
      nickname: "  새닉네임 ",
    });
    expect(button("게임 시작")).toBeInTheDocument();
    expect(screen.getByText("새닉네임")).toBeInTheDocument();
  });
});

describe("결과 화면의 로그인 진입점", () => {
  test("로그인하지 않았으면 기록되지 않는다는 안내 옆 로그인 링크로 로그인 화면에 갈 수 있다", () => {
    render(<GuestGame random={NORMAL} auth={fakeAuth()} />);
    reachResult();
    expect(
      screen.getByText(/로그인하지 않은 플레이는 기록되지 않습니다\./)
    ).toBeInTheDocument();
    const note = screen.getByText(/로그인하지 않은 플레이는/);
    fireEvent.click(within(note).getByRole("button", { name: "로그인" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "로그인" })
    ).toBeInTheDocument();
  });

  test("로그인한 상태면 비로그인 안내가 보이지 않는다", () => {
    render(
      <GuestGame
        random={NORMAL}
        auth={fakeAuth({ status: "signedIn", nickname: "도장왕" })}
      />
    );
    reachResult();
    expect(screen.getByText("시말서 3장 — 즉시 종료")).toBeInTheDocument();
    expect(screen.queryByText(/로그인하지 않은 플레이는/)).toBeNull();
  });

  test("결과 화면에서 로그인하면 시작 화면으로 돌아온다", async () => {
    render(<GuestGame random={NORMAL} auth={fakeAuth()} />);
    reachResult();
    const note = screen.getByText(/로그인하지 않은 플레이는/);
    fireEvent.click(within(note).getByRole("button", { name: "로그인" }));
    fill("이메일", "park.minsu@example.com");
    fill("비밀번호", "correct-horse");
    await submit("로그인");
    await waitFor(() => expect(button("게임 시작")).toBeInTheDocument());
    expect(screen.getByText("도장왕")).toBeInTheDocument();
  });
});

describe("닉네임 변경", () => {
  const SIGNED_IN: AuthState = { status: "signedIn", nickname: "도장왕" };
  function openChange(auth: AuthService) {
    render(<GuestGame random={NORMAL} auth={auth} />);
    fireEvent.click(button("닉네임 변경"));
  }

  test("로그인한 시작 화면에만 닉네임 변경 버튼이 있다", () => {
    const { unmount } = render(<GuestGame random={NORMAL} auth={fakeAuth(SIGNED_IN)} />);
    expect(button("닉네임 변경")).toBeInTheDocument();
    unmount();
    render(<GuestGame random={NORMAL} auth={fakeAuth()} />);
    expect(screen.queryByRole("button", { name: "닉네임 변경" })).toBeNull();
  });

  test("변경 화면에는 지금 닉네임이 채워진 입력과 저장, 돌아가기가 있고 12자까지만 입력된다", () => {
    openChange(fakeAuth(SIGNED_IN));
    expect(screen.getByRole("heading", { level: 1, name: "닉네임 변경" })).toBeInTheDocument();
    expect(screen.getByLabelText("닉네임")).toHaveValue("도장왕");
    expect(screen.getByLabelText("닉네임")).toHaveAttribute("maxlength", "12");
    expect(button("저장")).toBeInTheDocument();
    fireEvent.click(button("← 돌아가기"));
    expect(button("게임 시작")).toBeInTheDocument();
    expect(screen.getByText("도장왕")).toBeInTheDocument();
  });

  test("새 닉네임을 저장하면 시작 화면으로 돌아와 새 닉네임이 보인다", async () => {
    const auth = fakeAuth(SIGNED_IN);
    openChange(auth);
    fill("닉네임", "  새이름 ");
    await submit("저장");
    expect(auth.changeNickname).toHaveBeenCalledWith("  새이름 ");
    expect(button("게임 시작")).toBeInTheDocument();
    expect(screen.getByText("새이름")).toBeInTheDocument();
    expect(screen.queryByText("도장왕")).toBeNull();
  });

  test("길이가 맞지 않으면 오류가 보이고 요청하지 않는다", async () => {
    const auth = fakeAuth(SIGNED_IN);
    openChange(auth);
    fill("닉네임", " 가 ");
    await submit("저장");
    expect(screen.getByText("닉네임은 2~12자로 입력해 주세요.")).toBeInTheDocument();
    expect(auth.changeNickname).not.toHaveBeenCalled();
  });

  test("지금 닉네임과 같으면 안내만 보이고 요청하지 않으며, 대소문자만 바꾸는 것은 요청한다", async () => {
    const auth = fakeAuth({ status: "signedIn", nickname: "Stamp" });
    openChange(auth);
    fill("닉네임", "Stamp");
    await submit("저장");
    expect(screen.getByText("지금 닉네임과 같습니다.")).toBeInTheDocument();
    expect(auth.changeNickname).not.toHaveBeenCalled();
    fill("닉네임", "stamp");
    await submit("저장");
    expect(auth.changeNickname).toHaveBeenCalledWith("stamp");
  });

  test("다른 플레이어가 쓰는 닉네임이면 중복 안내가 보이고 화면과 입력이 남는다", async () => {
    openChange(fakeAuth(SIGNED_IN, { change: { ok: false, reason: "taken" } }));
    fill("닉네임", "남의이름");
    await submit("저장");
    expect(
      screen.getByText("이미 쓰고 있는 닉네임입니다. 다른 이름을 골라 주세요.")
    ).toBeInTheDocument();
    expect(screen.getByLabelText("닉네임")).toHaveValue("남의이름");
  });

  test("금칙어가 들어 있으면 중복과 다른 문구로 거절된다", async () => {
    openChange(fakeAuth(SIGNED_IN, { change: { ok: false, reason: "forbidden" } }));
    fill("닉네임", "나쁜말");
    await submit("저장");
    expect(
      screen.getByText("사용할 수 없는 닉네임입니다. 다른 이름을 골라 주세요.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/이미 쓰고 있는/)).toBeNull();
  });

  test("요청이 실패하면 안내가 보이고 입력한 값이 남아 다시 시도할 수 있다", async () => {
    openChange(fakeAuth(SIGNED_IN, { change: { ok: false, reason: "unknown" } }));
    fill("닉네임", "새이름");
    await submit("저장");
    expect(screen.getByRole("alert")).toHaveTextContent("잠시 후 다시 시도해 주세요.");
    expect(screen.getByLabelText("닉네임")).toHaveValue("새이름");
    expect(button("저장")).toBeEnabled();
  });

  test("저장하는 동안 저장 버튼이 눌리지 않는다", async () => {
    let finish!: (r: ChangeNicknameResult) => void;
    const auth = fakeAuth(SIGNED_IN);
    auth.changeNickname = vi.fn(
      () => new Promise<ChangeNicknameResult>((r) => (finish = r))
    );
    openChange(auth);
    fill("닉네임", "새이름");
    await act(async () => {
      fireEvent.click(button("저장"));
    });
    expect(button("저장")).toBeDisabled();
    await act(async () => finish({ ok: true, nickname: "새이름" }));
  });

  test("가입할 때 금칙어면 닉네임 아래에 금칙어 안내가 보인다", async () => {
    render(
      <GuestGame
        random={NORMAL}
        auth={fakeAuth(undefined, { signUp: { ok: false, reason: "nickname-forbidden" } })}
      />
    );
    fireEvent.click(button("로그인"));
    fireEvent.click(button("가입하기"));
    fill("이메일", "new@example.com");
    fill("비밀번호", "correct-horse");
    fill("닉네임", "나쁜말");
    await submit("가입하고 시작하기");
    expect(
      screen.getByText("사용할 수 없는 닉네임입니다. 다른 이름을 골라 주세요.")
    ).toBeInTheDocument();
  });
});
