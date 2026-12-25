import {
  buckets,
  overs,
  type State,
  type Outcome,
  type Ball,
  type Card,
  type Bucket,
} from "../../shared/types.js";
export const teams = [
  {
    name: "Mumbai Waves",
    players:
      "A Shah,R Rao,M Khan,K Roy,T Jain,V Sen,S Das,P Iyer,D Gill,B Dev,N Lal".split(
        ",",
      ),
  },
  {
    name: "Delhi Kites",
    players:
      "J Ali,H Kumar,L Bose,G Patil,Y Singh,F Kapur,U Nath,Z Rana,C Bhat,E Raj,I Soni".split(
        ",",
      ),
  },
];
const pair = (n: number) => [teams[(n - 1) % 2], teams[n % 2]];
export function start(id: string, maxOvers: number, prev?: State): State {
  const innings = (prev?.card.innings ?? 0) + 1;
  const [team, other] = pair(innings);
  const first = innings % 2 === 0 ? prev!.card : null;
  const card: Card = {
    innings,
    team: team.name,
    opponent: other.name,
    runs: 0,
    wickets: 0,
    legal: 0,
    overs: "0.0",
    rate: 0,
    extras: 0,
    batting: {},
    bowling: {},
    partnerships: [0],
    falls: [],
    overRuns: [],
    striker: team.players[0],
    partner: team.players[1],
    bowler: other.players[6],
    target: first ? first.runs + 1 : null,
    remaining: maxOvers * 6,
    required: first ? (first.runs + 1) / maxOvers : null,
    finished: false,
    recent: [],
  };
  return {
    id,
    maxOvers,
    card,
    first,
    seq: prev?.seq ?? 0,
    cycle: Math.ceil(innings / 2),
    result: "",
    status: "Live",
    lastResult: prev?.result || prev?.lastResult || "",
    next: { innings, over: 1 },
  };
}
export const points = (runs: number, bucket: Bucket) =>
  [10, 3, 0][
    Math.abs(buckets.indexOf(bucket) - (runs < 6 ? 0 : runs <= 10 ? 1 : 2))
  ];
const outcomes: Outcome[] = [
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  1,
  2,
  2,
  3,
  4,
  4,
  6,
  "W",
  "W",
  "Wd",
  "Nb",
];
export function draw() {
  return outcomes[Math.floor(Math.random() * outcomes.length)];
}
export function advance(prev: State, result: Outcome): Ball {
  const state = prev.card.finished
    ? start(prev.id, prev.maxOvers, prev)
    : structuredClone(prev);
  const c = state.card,
    { innings, striker: batter } = c;
  const [bat, field] = pair(innings);
  const over = Math.floor(c.legal / 6) + 1;
  const bowler = field.players[6 + ((over - 1) % 5)];
  if (c.overRuns.length < over) {
    c.overRuns.push(0);
    c.recent = [];
  }
  const delivery = c.recent.push(result);
  const legal = result !== "Wd" && result !== "Nb",
    wicket = result === "W";
  const batRuns = typeof result === "number" ? result : 0,
    extras = legal ? 0 : 1,
    runs = batRuns + extras;
  const a = (c.batting[batter] ??= {
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    out: false,
  });
  const d = (c.bowling[bowler] ??= { runs: 0, balls: 0, wickets: 0 });
  c.bowler = bowler;
  c.runs += runs;
  c.extras += extras;
  d.runs += runs;
  c.overRuns[over - 1] += runs;
  c.partnerships[c.wickets] += runs;
  if (legal) {
    c.legal++;
    a.balls++;
    d.balls++;
    a.runs += batRuns;
    if (result === 4) a.fours++;
    if (result === 6) a.sixes++;
    if (wicket) {
      a.out = true;
      d.wickets++;
      c.wickets++;
      c.falls.push(
        c.runs + "/" + c.wickets + " · " + batter + " (" + overs(c.legal) + ")",
      );
      if (c.wickets < 10) {
        c.striker = bat.players[c.wickets + 1];
        c.partnerships.push(0);
      }
    }
    if (Boolean(runs % 2) !== (c.legal % 6 === 0))
      [c.striker, c.partner] = [c.partner, c.striker];
  }
  c.overs = overs(c.legal);
  c.rate = c.legal ? +((c.runs * 6) / c.legal).toFixed(2) : 0;
  c.finished =
    c.wickets === 10 ||
    c.legal === state.maxOvers * 6 ||
    Boolean(c.target && c.runs >= c.target);
  c.remaining = c.finished ? 0 : state.maxOvers * 6 - c.legal;
  c.required =
    c.target && c.remaining
      ? +(((c.target - c.runs) * 6) / c.remaining).toFixed(2)
      : null;
  if (c.finished) {
    state.status = c.target ? "Complete" : "Innings break";
    if (c.target)
      state.result =
        c.runs >= c.target
          ? c.team + " won by " + (10 - c.wickets) + " wickets"
          : c.runs === c.target - 1
            ? "Match tied"
            : c.opponent + " won by " + (c.target - 1 - c.runs) + " runs";
  }
  state.next =
    c.finished || over === state.maxOvers
      ? { innings: innings + 1, over: 1 }
      : { innings, over: over + 1 };
  const commentary = wicket
    ? batter + " is out to " + bowler + "."
    : !legal
      ? (result === "Wd" ? "Wide" : "No ball") + ", one extra."
      : !runs
        ? "Dot ball to " + batter + "."
        : batter + " scores " + runs + (runs === 1 ? " run." : " runs.");
  return {
    type: "ball",
    matchId: state.id,
    seq: ++state.seq,
    innings,
    over,
    delivery,
    batter,
    bowler,
    batRuns,
    extras,
    runs,
    result,
    legal,
    wicket,
    at: Date.now(),
    commentary,
    source: "fallback",
    state,
  };
}
