import type { SignUpInput } from "@/lib/auth/types";

export type SignUpErrors = Partial<Record<keyof SignUpInput, string>>;

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 12;
export const PASSWORD_MIN = 8;

export function validateSignUp(input: SignUpInput): SignUpErrors {
  const errors: SignUpErrors = {};
  if (!/^\S+@\S+\.\S+$/.test(input.email.trim())) {
    errors.email = "이메일 형식이 올바르지 않습니다.";
  }
  if (input.password.length < PASSWORD_MIN) {
    errors.password = `비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다.`;
  }
  const nicknameLength = [...input.nickname.trim()].length;
  if (nicknameLength < NICKNAME_MIN || nicknameLength > NICKNAME_MAX) {
    errors.nickname = `닉네임은 ${NICKNAME_MIN}~${NICKNAME_MAX}자로 입력해 주세요.`;
  }
  return errors;
}
