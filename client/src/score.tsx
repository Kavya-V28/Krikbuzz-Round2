import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  LabelList,
} from "recharts";
import { Link } from "react-router-dom";
import { Waves, Diamond, ArrowUpRight, Radio, Sparkles } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import {
  overs,
  type State,
  type Ball,
  type Summary,
  type Card,
  type Outcome,
} from "../../shared/types.js";
import { api, base } from "./feed.js";
export function Mark({ team }: { team: string }) {
  return team.startsWith("M") ? (
    <span className="mark">
      <Waves />
    </span>
  ) : (
    <span className="mark kite">
      <Diamond />
    </span>
  );
}
function Chip({ v }: { v: Outcome }) {
  return <b className={"chip v" + v}>{v}</b>;
}
export function Hero({ s, home }: { s: State; home: boolean }) {
  const c = s.card;
  return (
    <section className="hero">
      <div className="between">
        <label>DEMO CUP / {s.maxOvers} OVERS</label>
        <label>
          Match {s.cycle} · {c.target ? "2nd" : "1st"} innings
        </label>
      </div>
      <div className="teams">
        <div>
          <Mark team={c.team} />
          {c.team}
        </div>
        <small>vs</small>
        <div>
          <Mark team={c.opponent} />
          {c.opponent}
        </div>
      </div>
      <div className="score">
        <strong>
          {c.runs}
          <span>/{c.wickets}</span>
        </strong>
        <b>
          {c.overs} <small>OV</small>
        </b>
      </div>
      <div className="line">
        <span>
          CRR <b>{c.rate.toFixed(2)}</b>
        </span>
        {c.target ? (
          <>
            <span>
              Target <b>{c.target}</b>
            </span>
            <span>
              {s.first?.runs}/{s.first?.wickets} ({s.first?.overs})
            </span>
            <span>
              RRR <b>{c.required ?? "–"}</b>
            </span>
          </>
        ) : (
          <span>{c.remaining} balls left</span>
        )}
      </div>
      <p>
        {s.result ||
          (c.finished
            ? "Innings break"
            : c.target
              ? c.team +
                " need " +
                (c.target - c.runs) +
                " off " +
                c.remaining +
                " balls"
              : c.team + " batting first")}
      </p>
      {home ? (
        <Link className="btn" to="/match/live">
          Open match centre <ArrowUpRight size={18} />
        </Link>
      ) : (
        <div className="line">
          <label>OVER {c.overRuns.length || 1}</label>
          {c.recent.map((v, i) => (
            <Chip key={i} v={v} />
          ))}
          <b>{c.overRuns.at(-1) || 0} runs</b>
        </div>
      )}
    </section>
  );
}
export function Players({ c, full = false }: { c: Card; full?: boolean }) {
  const bat = full ? Object.keys(c.batting) : [c.striker, c.partner];
  return (
    <section>
      <h2>{full ? c.team : "At the crease"}</h2>
      <table aria-label={c.team + " batting"}>
        <thead>
          <tr>
            <th>Batting</th>
            <th scope="col" aria-label="Runs">
              R
            </th>
            <th scope="col" aria-label="Balls faced">
              B
            </th>
            <th scope="col" aria-label="Fours">
              4s
            </th>
            <th scope="col" aria-label="Sixes">
              6s
            </th>
            <th scope="col" aria-label="Strike rate">
              SR
            </th>
          </tr>
        </thead>
        <tbody>
          {bat.map((n) => {
            const a = c.batting[n];
            return (
              <tr key={n}>
                <td>
                  {n}
                  {a?.out
                    ? " (out)"
                    : c.striker === n && !c.finished
                      ? " *"
                      : ""}
                </td>
                <td>{a?.runs || 0}</td>
                <td>{a?.balls || 0}</td>
                <td>{a?.fours || 0}</td>
                <td>{a?.sixes || 0}</td>
                <td>
                  {a?.balls ? ((100 * a.runs) / a.balls).toFixed(1) : "–"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {full && (
        <p>
          Extras {c.extras} · Total {c.runs}/{c.wickets} ({c.overs})
        </p>
      )}
      <table aria-label={c.opponent + " bowling"}>
        <thead>
          <tr>
            <th>Bowling</th>
            <th scope="col" aria-label="Overs">
              O
            </th>
            <th scope="col" aria-label="Runs conceded">
              R
            </th>
            <th scope="col" aria-label="Wickets">
              W
            </th>
            <th scope="col" aria-label="Economy rate">
              Econ
            </th>
          </tr>
        </thead>
        <tbody>
          {(full ? Object.keys(c.bowling) : [c.bowler]).map((n) => {
            const a = c.bowling[n];
            return (
              <tr key={n}>
                <td>{n}</td>
                <td>{overs(a?.balls || 0)}</td>
                <td>{a?.runs || 0}</td>
                <td>{a?.wickets || 0}</td>
                <td>{a?.balls ? ((6 * a.runs) / a.balls).toFixed(2) : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {full && (
        <>
          <h3>Fall of wickets</h3>
          <p>{c.falls.join(" • ") || "None yet"}</p>
          <h3>Runs per over</h3>
          <p className="sr-only">
            {c.overRuns
              .map((runs, i) => "Over " + (i + 1) + ": " + runs + " runs")
              .join(". ") || "No overs yet"}
          </p>
          <ResponsiveContainer width="100%" height={150}>
            <BarChart
              data={c.overRuns.map((runs, i) => ({ runs, over: i + 1 }))}
              margin={{ top: 25 }}
            >
              <XAxis dataKey="over" />
              <YAxis hide />
              <Bar dataKey="runs" radius={[5, 5, 0, 0]} fill="#16bb92">
                <LabelList position="top" fill="currentColor" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </>
      )}
    </section>
  );
}
export function Stream({ balls, home }: { balls: Ball[]; home: boolean }) {
  const rows = home
    ? balls.filter((b) => b.wicket || b.runs >= 4).slice(-5)
    : balls;
  return (
    <section>
      <h2>
        <Radio />
        {home ? "Latest highlights" : "Ball by ball"}
      </h2>
      {!rows.length && (
        <p>Waiting for {home ? "a boundary or wicket" : "the first ball"}…</p>
      )}
      {rows
        .slice()
        .reverse()
        .map((b) => (
          <div className="event" key={b.seq}>
            <small>
              {b.over - 1}.
              {b.legal ? b.state.card.legal % 6 || 6 : b.state.card.legal % 6}
            </small>
            <Chip v={b.result} />
            <div>
              <small>
                {b.bowler} to {b.batter} · #{b.seq}{" "}
                {b.source === "ai" ? " · AI" : " · Instant"}
              </small>
              <div>{b.commentary}</div>
            </div>
          </div>
        ))}
    </section>
  );
}
export function Recap() {
  const r = useQuery({
    queryKey: ["innings_summary"],
    queryFn: () => api<{ summary: Summary | null }>(base + "/summary"),
  });
  const v = r.data?.summary;
  return (
    <section>
      <h2>
        <Sparkles />
        {v?.ai ? "AI " : ""}Innings summary
      </h2>
      {v ? (
        <>
          <b>{v.title}</b>
          {v.highlights.map((h) => (
            <p key={h}>{h}</p>
          ))}
        </>
      ) : r.error ? (
        <button onClick={() => r.refetch()}>Retry</button>
      ) : (
        <p>Three highlights will appear after the innings.</p>
      )}
    </section>
  );
}
