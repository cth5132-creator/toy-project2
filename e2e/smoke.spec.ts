import { expect, test } from "@playwright/test";

test("홈 화면에서 게임 시작을 누르면 플레이 화면이 열린다", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("결재 도장 찍기");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "결재 도장 찍기"
  );

  await page.getByRole("button", { name: "게임 시작" }).click();

  await expect(page.getByRole("button", { name: "도장" })).toBeVisible();
  await expect(page.getByRole("button", { name: "반려" })).toBeVisible();
});
