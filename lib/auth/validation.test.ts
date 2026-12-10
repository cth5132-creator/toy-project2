import { describe, expect, test } from "vitest";

import { validateSignUp } from "@/lib/auth/validation";

const valid = {
  email: "park.minsu@example.com",
  password: "correct-horse",
  nickname: "도장왕",
};

describe("가입 입력 검증", () => {
  test("올바른 입력은 오류가 없다", () => {
    expect(validateSignUp(valid)).toEqual({});
  });

  test("이메일 형식이 올바르지 않으면 이메일 오류가 나온다", () => {
    expect(validateSignUp({ ...valid, email: "bad" }).email).toBe(
      "이메일 형식이 올바르지 않습니다."
    );
    expect(validateSignUp({ ...valid, email: "a@b" }).email).toBeDefined();
    expect(validateSignUp({ ...valid, email: "" }).email).toBeDefined();
  });

  test("비밀번호가 8자 미만이면 오류이고 8자는 통과한다", () => {
    expect(validateSignUp({ ...valid, password: "1234567" }).password).toBe(
      "비밀번호는 8자 이상이어야 합니다."
    );
    expect(
      validateSignUp({ ...valid, password: "12345678" }).password
    ).toBeUndefined();
  });

  test("닉네임은 앞뒤 공백을 뺀 2자 이상 12자 이하여야 한다", () => {
    expect(validateSignUp({ ...valid, nickname: "가" }).nickname).toBeDefined();
    expect(validateSignUp({ ...valid, nickname: " 가 " }).nickname).toBeDefined();
    expect(validateSignUp({ ...valid, nickname: "가나" }).nickname).toBeUndefined();
    expect(validateSignUp({ ...valid, nickname: " 가나 " }).nickname).toBeUndefined();
    expect(
      validateSignUp({ ...valid, nickname: "가".repeat(13) }).nickname
    ).toBeDefined();
    expect(
      validateSignUp({ ...valid, nickname: "가".repeat(12) }).nickname
    ).toBeUndefined();
  });

  test("여러 입력이 틀리면 각각의 오류가 함께 나온다", () => {
    const errors = validateSignUp({ email: "x", password: "1", nickname: "" });
    expect(Object.keys(errors).sort()).toEqual([
      "email",
      "nickname",
      "password",
    ]);
  });
});
