import { test, expect } from "@playwright/test";
test("fan journey, replay, offline score and mobile layout", async ({
  page,
  context,
}) => {
  const email = crypto.randomUUID() + "@example.org",
    password = crypto.randomUUID();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const link = (name: string) =>
    page.getByRole("link", { name, exact: true }).last();
  const seq = () =>
    page
      .locator("main small")
      .filter({ hasText: "Updated" })
      .first()
      .textContent()
      .then((t) => Number(t?.match(/#(\d+)/)?.[1]));
  const shot = async (name: string) =>
    page.screenshot({ path: "test-results/" + name + ".png" });
  await page.goto("/");
  await expect(page.locator(".status")).toHaveText("Live");
  await page.screenshot({ path: "test-results/home.png" });
  await link("Log in").click();
  await shot("login");
  await link("Create account").click();
  await shot("signup");
  await page.getByLabel("Display name").fill("Asha");
  async function fill() {
    await page.getByLabel("Email").fill(email);
    await page.locator("[name=password]").fill(password);
  }
  await fill();
  await button("Sign up").click();
  await link("Profile").click();
  await shot("profile");
  await button("Log out").click();
  await fill();
  await button("Log in").click();
  await expect(link("Profile")).toBeVisible();
  await link("Live Matches").click();
  await shot("live");
  const first = await seq();
  await expect.poll(seq).toBeGreaterThan(first);
  await link("Predictions").click();
  await button("6-10 runs").click();
  await shot("predictions");
  await button("Submit prediction").click();
  await expect(page.getByText("Your picks")).toBeVisible();
  await link("Leaderboard").click();
  await expect(
    page.getByRole("heading", { name: "Leaderboard" }),
  ).toBeVisible();
  await shot("leaderboard");
  await link("Chat").click();
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Super shot!");
  await button("Send").click();
  await expect(page.getByText("Super shot!")).toBeVisible();
  await shot("chat");
  await link("Ask AI").click();
  await page
    .getByRole("textbox", { name: "Question", exact: true })
    .fill("Current score?");
  await button("Send").click();
  await expect(page.getByRole("log")).toContainText("overs");
  await shot("ask");
  await link("Scorecard").click();
  await shot("scorecard");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const before = await seq();
  await context.setOffline(true);
  await expect(page.locator(".status")).toHaveText("Offline");
  await page.reload();
  await expect(page.getByText("Fall of wickets").first()).toBeVisible();
  await shot("offline");
  await page.waitForTimeout(2200);
  await context.setOffline(false);
  await expect(page.locator(".status")).toHaveText("Live");
  await expect.poll(seq).toBeGreaterThan(before + 1);
  await page.setViewportSize({ width: 375, height: 812 });
  await link("Live").click();
  await page.screenshot({ path: "test-results/mobile.png" });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await button("Switch theme").click();
  await shot("light");
  await page.goto("/admin");
  await expect(page.getByText("Administrator access required.")).toBeVisible();
});
test("operator sign-in and manual simulation", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("operator@example.org");
  await page.locator("[name=password]").fill(process.env.E2E_OPERATOR_SECRET!);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByRole("link", { name: "Admin", exact: true }).click();
  await page.getByRole("button", { name: "Simulate next delivery" }).click();
  await expect(page.getByText("Delivery recorded")).toBeVisible();
  await page.screenshot({ path: "test-results/admin.png" });
});
