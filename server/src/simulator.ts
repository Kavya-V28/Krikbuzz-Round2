import { cfg, id, Failure } from "./config.js";
import { state, tx, emit, board, pool } from "./db.js";
import { advance, draw, points } from "./game.js";
import type { Outcome, Bucket, Ball } from "../../shared/types.js";
import type { PoolClient } from "pg";

export async function predict(
  uid: string,
  innings: number,
  over: number,
  bucket: Bucket,
) {
  return tx(async (c) => {
    const target = (await state(c, true)).next;
    if (target.innings !== innings || target.over !== over)
      throw new Failure(409, "This prediction window is closed.");
    const r = await c.query(
      "INSERT INTO predictions(match,innings,ov,uid,bucket) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
      [id, innings, over, uid, bucket],
    );
    if (!r.rowCount) throw new Failure(409, "Already predicted.");
    return { innings, over, bucket };
  });
}
export async function settle(c: PoolClient, b: Ball) {
  const s = b.state.card;
  const actual = s.overRuns[b.over - 1];
  await c.query(
    "UPDATE predictions SET points=case bucket when '0-5' then $4::int when '6-10' then $5::int else $6::int end WHERE match=$1 AND innings=$2 AND ov=$3 AND points IS NULL",
    [
      id,
      b.innings,
      b.over,
      points(actual, "0-5"),
      points(actual, "6-10"),
      points(actual, "11+"),
    ],
  );
  if (s.finished)
    await c.query(
      "UPDATE predictions SET points=-1 WHERE match=$1 AND innings=$2 AND ov>$3 AND points IS NULL",
      [id, b.innings, b.over],
    );
  await emit(c, { type: "prediction_update", seq: b.seq });
  await emit(c, { type: "leaderboard", leaderboard: await board(c) });
}
export async function tick(manual = false, outcome?: Outcome) {
  return tx(async (c) => {
    const previous = await state(c, true);
    if (
      !manual &&
      !(
        await c.query(
          "SELECT 1 FROM simulator WHERE match=$1 AND due<=clock_timestamp()",
          [id],
        )
      ).rowCount
    )
      return null;
    const b = advance(previous, outcome ?? draw());
    const { seq, innings, over } = b,
      s = b.state.card;
    await c.query(
      "INSERT INTO cycles(match,cycle,result) VALUES($1,$2,$3) ON CONFLICT(match,cycle) DO UPDATE SET result=excluded.result",
      [id, b.state.cycle, b.state.result],
    );
    await c.query(
      "INSERT INTO innings VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(match,innings) DO UPDATE SET runs=excluded.runs,wickets=excluded.wickets,legal=excluded.legal,card=excluded.card",
      [id, innings, b.state.cycle, s.team, s.runs, s.wickets, s.legal, s],
    );
    await c.query(
      "INSERT INTO stats VALUES($1,$2,$3,'bat',$4),($1,$2,$5,'bowl',$6) ON CONFLICT(match,innings,player,kind) DO UPDATE SET figures=excluded.figures",
      [
        id,
        innings,
        b.batter,
        s.batting[b.batter],
        b.bowler,
        s.bowling[b.bowler],
      ],
    );
    await c.query(
      "INSERT INTO balls(match,seq,innings,ov,delivery,batter,bowler,bat_runs,extra,extra_type,wicket,legal,score,commentary,source,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)",
      [
        id,
        seq,
        innings,
        over,
        b.delivery,
        b.batter,
        b.bowler,
        b.batRuns,
        b.extras,
        b.legal ? null : b.result,
        b.wicket,
        b.legal,
        s.runs,
        b.commentary,
        b.source,
        b,
      ],
    );
    await c.query(
      "UPDATE simulator SET state=$1,seq=$2,due=clock_timestamp()+$3::int * interval '1 millisecond' WHERE match=$4",
      [b.state, seq, Math.min(cfg.SIMULATION_INTERVAL_MS, 2850), id],
    );
    await emit(c, b);
    if (b.wicket) await emit(c, { type: "wicket", seq });
    if (s.finished || (b.legal && s.legal % 6 === 0)) await settle(c, b);
    if (s.finished || b.delivery === 1)
      await emit(c, { type: "match_update", seq });
    const jobs = [
      "commentary",
      ...(s.finished ? ["summary"] : []),
      ...(b.wicket ? ["push"] : []),
    ];
    await c.query(
      "INSERT INTO jobs(match,seq,kind) SELECT $1,$2,unnest($3::text[])",
      [id, seq, jobs],
    );
    return b;
  });
}
export async function history(
  since: number,
  end = 2147483647,
  limit = 256,
): Promise<Ball[]> {
  return (
    await pool.query(
      "SELECT payload FROM balls WHERE match=$1 AND seq>$2 AND seq<=$3 ORDER BY seq LIMIT $4",
      [id, since, end, limit],
    )
  ).rows.map((r) => r.payload);
}
