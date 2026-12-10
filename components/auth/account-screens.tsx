"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type {
  ChangeNicknameResult,
  SignInResult,
  SignUpInput,
  SignUpResult,
} from "@/lib/auth/types";
import {
  NICKNAME_MAX,
  NICKNAME_MIN,
  validateNickname,
  validateSignUp,
  type SignUpErrors,
} from "@/lib/auth/validation";

export function ScreenFrame({
  title,
  description,
  onBack,
  children,
}: {
  title: string;
  description: string;
  onBack: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col gap-5 pt-2">
      <Button variant="ghost" size="sm" className="self-start" onClick={onBack}>
        ← 돌아가기
      </Button>
      <div className="grid gap-1.5">
        <h1 className="font-heading text-2xl font-bold tracking-tight">
          {title}
        </h1>
        <p className="text-sm leading-relaxed break-keep text-muted-foreground">
          {description}
        </p>
      </div>
      {children}
    </div>
  );
}

function AlertBox({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
    >
      {children}
    </div>
  );
}

function SwitchLink({
  prompt,
  label,
  onClick,
}: {
  prompt: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <p className="text-center text-sm text-muted-foreground">
      {prompt}{" "}
      <button
        type="button"
        className="font-semibold text-foreground underline underline-offset-3"
        onClick={onClick}
      >
        {label}
      </button>
    </p>
  );
}

const NICKNAME_TAKEN = "이미 쓰고 있는 닉네임입니다. 다른 이름을 골라 주세요.";
const NICKNAME_FORBIDDEN = "사용할 수 없는 닉네임입니다. 다른 이름을 골라 주세요.";

export function LoginScreen({
  onBack,
  onSignup,
  onSubmit,
}: {
  onBack: () => void;
  onSignup: () => void;
  onSubmit: (email: string, password: string) => Promise<SignInResult>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<"invalid" | "unknown" | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    const result = await onSubmit(email.trim(), password);
    setPending(false);
    if (!result.ok) setFailure(result.reason);
  }

  return (
    <ScreenFrame
      title="로그인"
      description="로그인하지 않아도 게임은 할 수 있어요."
      onBack={onBack}
    >
      <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
        {failure === "invalid" && (
          <AlertBox>이메일 또는 비밀번호가 맞지 않습니다.</AlertBox>
        )}
        {failure === "unknown" && (
          <AlertBox>잠시 후 다시 시도해 주세요.</AlertBox>
        )}
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="login-email">이메일</FieldLabel>
            <Input
              id="login-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              className="h-12 text-base"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="login-password">비밀번호</FieldLabel>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              className="h-12 text-base"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
        </FieldGroup>
        <Button type="submit" className="h-12 text-base" disabled={pending}>
          로그인
        </Button>
      </form>
      <SwitchLink prompt="계정이 없나요?" label="가입하기" onClick={onSignup} />
    </ScreenFrame>
  );
}

export function SignupScreen({
  onBack,
  onLogin,
  onSubmit,
}: {
  onBack: () => void;
  onLogin: () => void;
  onSubmit: (input: SignUpInput) => Promise<SignUpResult>;
}) {
  const [input, setInput] = useState<SignUpInput>({
    email: "",
    password: "",
    nickname: "",
  });
  const [errors, setErrors] = useState<SignUpErrors>({});
  const [unknown, setUnknown] = useState(false);
  const [pending, setPending] = useState(false);

  const set = (key: keyof SignUpInput) => (e: { target: { value: string } }) =>
    setInput((prev) => ({ ...prev, [key]: e.target.value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setUnknown(false);
    const found = validateSignUp(input);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setPending(true);
    const result = await onSubmit(input);
    setPending(false);
    if (result.ok) return;
    if (result.reason === "email-taken") {
      setErrors({ email: "이미 가입된 이메일입니다. 로그인해 주세요." });
    } else if (result.reason === "nickname-taken") {
      setErrors({ nickname: NICKNAME_TAKEN });
    } else if (result.reason === "nickname-forbidden") {
      setErrors({ nickname: NICKNAME_FORBIDDEN });
    } else {
      setErrors({});
      setUnknown(true);
    }
  }

  return (
    <ScreenFrame
      title="가입하기"
      description="닉네임은 나중에 순위표에 보입니다. 다른 사람과 겹치면 쓸 수 없어요."
      onBack={onBack}
    >
      <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
        {unknown && <AlertBox>잠시 후 다시 시도해 주세요.</AlertBox>}
        <FieldGroup>
          <Field data-invalid={errors.email ? true : undefined}>
            <FieldLabel htmlFor="signup-email">이메일</FieldLabel>
            <Input
              id="signup-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              className="h-12 text-base"
              value={input.email}
              onChange={set("email")}
              aria-invalid={errors.email ? true : undefined}
            />
            {errors.email && <FieldError>{errors.email}</FieldError>}
          </Field>
          <Field data-invalid={errors.password ? true : undefined}>
            <FieldLabel htmlFor="signup-password">비밀번호</FieldLabel>
            <Input
              id="signup-password"
              type="password"
              autoComplete="new-password"
              className="h-12 text-base"
              value={input.password}
              onChange={set("password")}
              aria-invalid={errors.password ? true : undefined}
            />
            <FieldDescription>8자 이상</FieldDescription>
            {errors.password && <FieldError>{errors.password}</FieldError>}
          </Field>
          <Field data-invalid={errors.nickname ? true : undefined}>
            <FieldLabel htmlFor="signup-nickname">닉네임</FieldLabel>
            <Input
              id="signup-nickname"
              type="text"
              autoComplete="nickname"
              maxLength={NICKNAME_MAX}
              className="h-12 text-base"
              value={input.nickname}
              onChange={set("nickname")}
              aria-invalid={errors.nickname ? true : undefined}
            />
            <FieldDescription>2~12자</FieldDescription>
            {errors.nickname && <FieldError>{errors.nickname}</FieldError>}
          </Field>
        </FieldGroup>
        <Button type="submit" className="h-12 text-base" disabled={pending}>
          가입하고 시작하기
        </Button>
      </form>
      <SwitchLink prompt="이미 계정이 있나요?" label="로그인" onClick={onLogin} />
    </ScreenFrame>
  );
}

export function NicknameScreen({
  current,
  onBack,
  onSubmit,
}: {
  current: string;
  onBack: () => void;
  onSubmit: (nickname: string) => Promise<ChangeNicknameResult>;
}) {
  const [nickname, setNickname] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [unknown, setUnknown] = useState(false);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setUnknown(false);
    const invalid = validateNickname(nickname);
    if (invalid) return setError(invalid);
    if (nickname.trim() === current) return setError("지금 닉네임과 같습니다.");
    setError(null);

    setPending(true);
    const result = await onSubmit(nickname);
    setPending(false);
    if (result.ok) return;
    if (result.reason === "taken") setError(NICKNAME_TAKEN);
    else if (result.reason === "forbidden") setError(NICKNAME_FORBIDDEN);
    else if (result.reason === "same") setError("지금 닉네임과 같습니다.");
    else if (result.reason === "invalid") {
      setError(`닉네임은 ${NICKNAME_MIN}~${NICKNAME_MAX}자로 입력해 주세요.`);
    } else setUnknown(true);
  }

  return (
    <ScreenFrame
      title="닉네임 변경"
      description="바꾸면 이전 기록도 새 닉네임으로 순위표에 보입니다."
      onBack={onBack}
    >
      <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
        {unknown && <AlertBox>잠시 후 다시 시도해 주세요.</AlertBox>}
        <FieldGroup>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor="change-nickname">닉네임</FieldLabel>
            <Input
              id="change-nickname"
              type="text"
              autoComplete="nickname"
              maxLength={NICKNAME_MAX}
              className="h-12 text-base"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              aria-invalid={error ? true : undefined}
            />
            <FieldDescription>2~12자</FieldDescription>
            {error && <FieldError>{error}</FieldError>}
          </Field>
        </FieldGroup>
        <Button type="submit" className="h-12 text-base" disabled={pending}>
          저장
        </Button>
      </form>
    </ScreenFrame>
  );
}
