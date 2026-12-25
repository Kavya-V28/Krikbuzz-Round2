import { it, expect } from "vitest";
import { start, advance, points } from "../src/game.js";
import type { Outcome } from "../../shared/types.js";
it.each([0, 1, 2, 3, 4, 6, "W", "Wd", "Nb"] as Outcome[])("scores %s", (x) => {
  const b = advance(start("demo", 5), x),
    c = b.state.card;
  expect(c.runs).toBe(typeof x === "number" ? x : x === "W" ? 0 : 1);
  expect(c.wickets).toBe(+(x === "W"));
  expect(c.legal).toBe(+(x !== "Wd" && x !== "Nb"));
  expect(c.batting[b.batter].runs).toBe(typeof x === "number" ? x : 0);
  expect(c.bowling[b.bowler].runs).toBe(c.runs);
  expect(c.extras + c.legal).toBe(1);
});
it("completes an over, chase and resumes a fresh cycle", () => {
  let s = start("demo", 1);
  for (let n = 0; n < 6; n++) s = advance(s, n === 0 ? 4 : 0).state;
  expect(s.card).toMatchObject({ overs: "1.0", rate: 4, finished: true });
  s = advance(s, 6).state;
  expect(s.result).toContain("won");
  expect(advance(s, 1).state).toMatchObject({
    cycle: 2,
    seq: 8,
    card: { innings: 3 },
  });
});
it("ends all out", () => {
  let s = start("demo", 5);
  for (let i = 0; i < 10; i++) s = advance(s, "W").state;
  expect(s.card.finished).toBe(true);
});
it("scores exact, adjacent and miss", () =>
  expect([
    points(5, "0-5"),
    points(6, "0-5"),
    points(11, "0-5"),
    points(10, "6-10"),
  ]).toEqual([10, 3, 0, 10]));
