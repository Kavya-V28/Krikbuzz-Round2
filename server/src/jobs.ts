import * as push from "web-push";
import { pool, tx, emit } from "./db.js";
import { comment, recap } from "./ai.js";
import { cfg, id, log } from "./config.js";
import type { Ball } from "../../shared/types.js";
if (cfg.VAPID_PRIVATE_KEY && cfg.VAPID_PUBLIC_KEY && cfg.VAPID_SUBJECT)
  push.setVapidDetails(
    cfg.VAPID_SUBJECT,
    cfg.VAPID_PUBLIC_KEY,
    cfg.VAPID_PRIVATE_KEY,
  );

export async function testPush(uid: string, endpoint: string) {
  const row = (
    await pool.query(
      "SELECT data FROM subscriptions WHERE endpoint=$1 AND uid=$2",
      [endpoint, uid],
    )
  ).rows[0];
  if (!row) return "missing";
  try {
    await push.sendNotification(
      row.data,
      JSON.stringify({
        title: "Krikbuzz Live",
        body: "Test notification. Wicket alerts are enabled.",
      }),
      { TTL: 60, timeout: 5000 },
    );
    return "accepted";
  } catch (err) {
    if ([404, 410].includes((err as { statusCode: number }).statusCode)) {
      await pool.query(
        "DELETE FROM subscriptions WHERE endpoint=$1 AND uid=$2",
        [endpoint, uid],
      );
      return "missing";
    }
    return "failed";
  }
}
async function notifyWicket(b: Ball) {
  const subs = (await pool.query("SELECT * FROM subscriptions")).rows;
  for (const row of subs) {
    try {
      await push.sendNotification(
        row.data,
        JSON.stringify({
          body:
            b.commentary + " " + b.state.card.runs + "/" + b.state.card.wickets,
          seq: b.seq,
        }),
        { TTL: 120, timeout: 5000 },
      );
    } catch (e) {
      if ([404, 410].includes((e as { statusCode: number }).statusCode))
        await pool.query("DELETE FROM subscriptions WHERE endpoint=$1", [
          row.endpoint,
        ]);
    }
  }
}
export async function processJob() {
  const job = (
    await pool.query(
      `UPDATE jobs SET attempts=attempts+1,due=now()+interval '30 seconds',done=(kind='push')
 WHERE (match,seq,kind)=(SELECT match,seq,kind FROM jobs WHERE match=$1 AND NOT done AND due<=now() AND attempts<3 ORDER BY due,seq FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`,
      [id],
    )
  ).rows[0];
  if (!job) return false;
  const { seq, kind, attempts } = job;
  const b: Ball = (
    await pool.query("SELECT payload FROM balls WHERE match=$1 AND seq=$2", [
      id,
      seq,
    ])
  ).rows[0].payload;
  if (kind === "push") {
    await notifyWicket(b);
    return true;
  }
  const text = kind === "commentary" ? await comment(b) : null;
  const summary = kind === "summary" ? await recap(b.state) : null;
  if (!text && !summary?.ai && attempts < 3) {
    await pool.query(
      "UPDATE jobs SET due=now()+interval '3 seconds' * attempts WHERE match=$1 AND seq=$2 AND kind=$3 AND attempts=$4",
      [id, seq, kind, attempts],
    );
    return false;
  }
  return tx(async (c) => {
    if (
      !(
        await c.query(
          "UPDATE jobs SET done=true WHERE match=$1 AND seq=$2 AND kind=$3 AND attempts=$4 AND NOT done RETURNING seq",
          [id, seq, kind, attempts],
        )
      ).rowCount
    )
      return false;
    if (text) {
      b.commentary = text;
      b.source = "ai";
      await c.query(
        "UPDATE balls SET payload=$1,source='ai',commentary=$2 WHERE match=$3 AND seq=$4",
        [b, text, id, seq],
      );
      await emit(c, { type: "commentary", seq, commentary: text });
    }
    if (summary) {
      await c.query(
        "INSERT INTO summaries VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [id, b.innings, summary],
      );
      await emit(c, { type: "innings_summary", summary });
    }
    return true;
  });
}
export function jobs(notify: () => void) {
  let stopped = false,
    active = false;
  const timer = setInterval(async () => {
    if (stopped || active) return;
    active = true;
    try {
      if (await processJob()) notify();
    } catch {
      log("job_retry");
    } finally {
      active = false;
    }
  }, 150);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
