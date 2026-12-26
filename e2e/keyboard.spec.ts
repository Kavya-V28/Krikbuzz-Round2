import { test, expect, type Page, type Locator } from "@playwright/test";

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 35; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) {
      await expect(target).toHaveCSS("outline-style", "solid");
      return;
    }
  }
  throw Error("Control could not be reached with Tab");
}
test("keyboard-only navigation, accessible score and answer log", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await expect(page.locator(".status")).toHaveText("Live");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to main content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(
    page.getByRole("link", { name: "Log in", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(
    page.getByRole("button", { name: "Switch theme" }),
  ).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.locator(".light")).toHaveCount(1);
  await tabTo(
    page,
    page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("link", { name: "Live Matches" }),
  );
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await tabTo(page, page.getByRole("link", { name: "Scorecard" }));
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("table", { name: /batting/ }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Strike rate" }).first(),
  ).toBeVisible();
  await tabTo(page, page.getByRole("link", { name: "Ask AI" }));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("textbox", { name: "Question" }));
  await page.keyboard.type("What is the current score?");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("log", { name: "Match questions and answers" }),
  ).toContainText("overs");
});
