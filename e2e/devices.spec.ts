import { test, expect } from "@playwright/test";
test("voice review, stop, explicit send and permission denial", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let count = 0;
    class Recognition {
      onresult!: (e: unknown) => void;
      onerror!: (e: unknown) => void;
      onend!: () => void;
      start() {
        if (++count === 1)
          this.onresult({ results: [[{ transcript: "Current score?" }]] });
        else this.onerror({ error: "not-allowed" });
      }
      stop() {
        this.onend();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Recognition });
  });
  await page.goto("/match/ask");
  await page.getByRole("button", { name: "Voice" }).click();
  await expect(
    page.getByRole("textbox", { name: "Question", exact: true }),
  ).toHaveValue("Current score?");
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  await page.getByRole("button", { name: "Stop listening" }).click();
  await page
    .getByRole("textbox", { name: "Question", exact: true })
    .fill("How many sixes?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("log")).toContainText("sixes");
  await page.getByRole("button", { name: "Voice" }).click();
  await expect(page.getByText(/Microphone access denied/)).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Question", exact: true }),
  ).toBeEditable();
});
test("browser push event shows a single notification per wicket", async ({
  context,
  page,
  baseURL,
}) => {
  await context.grantPermissions(["notifications"], { origin: baseURL });
  const session = await context.newCDPSession(page);
  let registrationId = "";
  session.on("ServiceWorker.workerRegistrationUpdated", (e) => {
    for (const reg of e.registrations)
      if (reg.scopeURL === baseURL + "/") registrationId = reg.registrationId;
  });
  await session.send("ServiceWorker.enable");
  await page.goto("/");
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const worker = reg.active!;
    if (worker.state !== "activated") {
      await new Promise<void>((resolve) =>
        worker.addEventListener("statechange", () => {
          if (worker.state === "activated") resolve();
        }),
      );
    }
  });
  await expect.poll(() => registrationId).not.toBe("");
  const dispatch = async (body: string) =>
    session.send("ServiceWorker.deliverPushMessage", {
      origin: baseURL!,
      registrationId,
      data: JSON.stringify({ seq: 19, body }),
    });
  const visible = () =>
    page.evaluate(async () =>
      (await (await navigator.serviceWorker.ready).getNotifications()).map(
        (n) => [n.title, n.body, n.tag],
      ),
    );
  for (const body of ["Wicket at 20/1", "Updated wicket at 20/1"]) {
    await dispatch(body);
    await expect.poll(visible).toEqual([["Wicket!", body, "wicket-19"]]);
  }
  await page.evaluate(async () => {
    for (const n of await (
      await navigator.serviceWorker.ready
    ).getNotifications())
      n.close();
  });
});

test("missed wickets are counted once and live wickets stay separate", async ({
  page,
  request,
}) => {
  const state = await (await request.get("/api/matches/demo")).json();
  const seq = state.seq;
  await page.addInitScript((s) => {
    localStorage.snapshot = JSON.stringify({ s, balls: [] });
  }, state);
  await page.routeWebSocket("**/ws?*", (socket) => {
    const ball = (n: number) =>
      socket.send(
        JSON.stringify({
          type: "ball",
          seq: n,
          wicket: true,
          state: { ...state, seq: n },
          result: "W",
          commentary: "Wicket",
          at: Date.now(),
          over: 1,
          delivery: 1,
          batter: "M Khan",
        }),
      );
    ball(seq + 1);
    ball(seq + 1);
    ball(seq + 2);
    socket.send(JSON.stringify({ type: "ready", seq: seq + 2 }));
    ball(seq + 3);
  });
  await page.goto("/");
  const summary = page.getByText("2 wickets while disconnected");
  await expect(summary).toBeVisible();
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(summary).toHaveCount(0);
});
