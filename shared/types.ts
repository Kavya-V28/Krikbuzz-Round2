export const buckets = ["0-5", "6-10", "11+"] as const;
export type Bucket = (typeof buckets)[number];
export type Outcome = 0 | 1 | 2 | 3 | 4 | 6 | "W" | "Wd" | "Nb";
export type User = {
  id: string;
  name: string;
  email: string;
  role: "fan" | "admin";
};
export type Auth = { token: string; user: User };
export type Batter = {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
};
export type Bowler = { runs: number; balls: number; wickets: number };
export type Card = {
  innings: number;
  team: string;
  opponent: string;
  runs: number;
  wickets: number;
  legal: number;
  overs: string;
  rate: number;
  extras: number;
  batting: Record<string, Batter>;
  bowling: Record<string, Bowler>;
  partnerships: number[];
  falls: string[];
  overRuns: number[];
  striker: string;
  partner: string;
  bowler: string;
  target: number | null;
  remaining: number;
  required: number | null;
  finished: boolean;
  recent: Outcome[];
};
export type State = {
  id: string;
  cycle: number;
  seq: number;
  maxOvers: number;
  first: Card | null;
  card: Card;
  result: string;
  status: string;
  next: { innings: number; over: number };
  lastResult: string;
};
export type Ball = {
  type: "ball";
  matchId: string;
  seq: number;
  innings: number;
  over: number;
  delivery: number;
  batter: string;
  bowler: string;
  batRuns: number;
  extras: number;
  runs: number;
  result: Outcome;
  legal: boolean;
  wicket: boolean;
  at: number;
  commentary: string;
  source: "fallback" | "ai";
  state: State;
};
export type PickRow = {
  innings: number;
  over: number;
  bucket: Bucket;
  points: number | null;
};
export type Rank = {
  userId: string;
  name: string;
  points: number;
  correct: number;
  total: number;
  accuracy: number;
  rank: number;
};
export type Chat = { id: string; name: string; text: string; at: number };
export type Summary = {
  innings: number;
  title: string;
  highlights: string[];
  ai: boolean;
};
export type Event =
  | Ball
  | { type: "commentary"; seq: number; commentary: string }
  | { type: "chat"; chat: Chat }
  | { type: "leaderboard"; leaderboard: Rank[] }
  | { type: "innings_summary"; summary: Summary }
  | {
      type: "match_update" | "prediction_update" | "wicket" | "ready";
      seq: number;
    }
  | { type: "error"; message: string };
export const overs = (n: number) => Math.floor(n / 6) + "." + (n % 6);
export type Status = {
  simulator: boolean;
  seq: number;
  clients: number;
  redis: boolean;
  database: boolean;
  ai: string;
  counts: { decision: string; count: number }[];
  pending: number;
};
export type Answer = { answer: string; seq: number };
