import {
  useState,
  useRef,
  useEffect,
  useContext,
  createContext,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Trophy, Target, Mic, Send } from "lucide-react";
import { api, base, qc } from "./feed.js";
import {
  buckets,
  type State,
  type User,
  type Rank,
  type PickRow,
  type Chat,
  type Answer,
  type Bucket,
} from "../../shared/types.js";
export const Context = createContext<{
  user?: User;
  live: boolean;
  toast: (s: string) => void;
}>({ live: false, toast: () => {} });
export function useTask() {
  const [error, set] = useState(""),
    [busy, start] = useState(false);
  async function run(f: () => Promise<void>) {
    start(true);
    set("");
    try {
      await f();
    } catch (e) {
      set((e as Error).message);
    } finally {
      start(false);
    }
  }
  return { busy, run, error: error && <p role="alert">{error}</p> };
}
const login = (
  <Link className="btn" to="/login">
    Log in to join
  </Link>
);
export function Predict({ s }: { s: State }) {
  const { user, live, toast } = useContext(Context),
    { innings, over } = s.next;
  const [pick, set] = useState<Bucket>();
  const { busy, run, error } = useTask();
  const q = useQuery({
    queryKey: ["prediction_update", user?.id],
    enabled: !!user,
    queryFn: () => api<{ picks: PickRow[] }>(base + "/predictions/me"),
  });
  const rows = q.data?.picks || [],
    locked = rows.find((p) => p.innings === innings && p.over === over);
  return (
    <section>
      <h2>
        <Target />
        Predict the over
      </h2>
      <label>
        INNINGS {innings} / OVER {over} · {locked ? "Locked" : "Open"}
      </label>
      <h3>How many runs will they score?</h3>
      <div className="choices">
        {buckets.map((b) => (
          <button
            key={b}
            disabled={!user || !!locked || !live || busy}
            aria-pressed={(locked?.bucket || pick) === b}
            onClick={() => set(b)}
          >
            {b}
            <small> runs</small>
          </button>
        ))}
      </div>
      {!user ? (
        login
      ) : locked ? (
        <p>Prediction locked · {locked.bucket} runs</p>
      ) : (
        <button
          className="btn"
          disabled={!pick || !live || busy}
          onClick={() =>
            run(async () => {
              await api(base + "/predictions", { innings, over, bucket: pick });
              await q.refetch();
              toast("Prediction saved");
              set(undefined);
            })
          }
        >
          Submit prediction
        </button>
      )}
      {error}
      <p>Exact +10 · Adjacent +3 · Miss 0</p>
      {q.error && <button onClick={() => q.refetch()}>Retry</button>}
      {!!rows.length && (
        <>
          <h3>Your picks</h3>
          {rows.slice(0, 8).map((p) => (
            <p className="between" key={p.innings + "-" + p.over}>
              I{p.innings} · Over {p.over} {p.bucket}{" "}
              <b>
                {p.points === null
                  ? "Pending"
                  : p.points < 0
                    ? "Void"
                    : "+" + p.points}
              </b>
            </p>
          ))}
        </>
      )}
    </section>
  );
}
export function Board() {
  const { user } = useContext(Context);
  const q = useQuery({
    queryKey: ["leaderboard"],
    queryFn: () => api<{ leaderboard: Rank[] }>(base + "/leaderboard"),
  });
  const rows = q.data?.leaderboard || [];
  return (
    <section>
      <h2>
        <Trophy />
        Leaderboard
      </h2>
      {q.error ? (
        <button onClick={() => q.refetch()}>Retry</button>
      ) : !rows.length ? (
        <p>
          {q.isPending ? "Loading…" : "Make a prediction to join the rankings."}
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Fan</th>
              <th>Correct / picks</th>
              <th>Hit rate</th>
              <th>Pts</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.userId}
                className={user?.id === r.userId ? "mine" : ""}
              >
                <td>
                  #{r.rank} <b className="chip">{r.name[0]}</b> {r.name}
                  {r.userId === user?.id ? " (you)" : ""}
                </td>
                <td>
                  {r.correct}/{r.total}
                </td>
                <td>{r.accuracy}%</td>
                <td>{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
type Speech = {
  onresult: (e: { results: { transcript: string }[][] }) => void;
  onend: () => void;
  onerror: (event: { error: string }) => void;
  start: () => void;
  stop: () => void;
};
export function Talk({ ai = false }: { ai?: boolean }) {
  const { user, live } = useContext(Context),
    { busy, error, run } = useTask();
  const [value, set] = useState(""),
    [history, append] = useState<(Answer & { q: string })[]>([]);
  const voice = useRef<Speech | null>(null),
    [listening, listen] = useState(false),
    [message, say] = useState("");
  const w = window as Window & {
    SpeechRecognition?: new () => Speech;
    webkitSpeechRecognition?: new () => Speech;
  };
  const SpeechInput = w.SpeechRecognition || w.webkitSpeechRecognition;
  const q = useQuery({
    queryKey: ["chat"],
    enabled: !ai,
    queryFn: () => api<{ chat: Chat[] }>(base + "/chat"),
  });
  const following = useRef(true),
    list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (following.current && list.current)
      list.current.scrollTop = list.current.scrollHeight;
  }, [history, q.data]);
  useEffect(() => () => voice.current?.stop(), []);
  useEffect(() => {
    if (import.meta.env.MODE !== "android" || !ai) return;
    function transcript(e: Event) {
      set(String((e as CustomEvent).detail).slice(0, 240));
      say("Review the transcript, then press Send.");
    }
    window.addEventListener("krikvoice", transcript);
    return () => window.removeEventListener("krikvoice", transcript);
  }, [ai]);
  function record() {
    if (import.meta.env.MODE === "android") {
      location.assign("krikbuzz://voice");
      return;
    }
    if (!SpeechInput) return;
    try {
      if (listening) {
        voice.current?.stop();
        listen(false);
        return;
      }
      const rec = (voice.current = new SpeechInput());
      rec.onresult = (e) => {
        if (voice.current !== rec) return;
        set(e.results[0][0].transcript.slice(0, 240));
        say("Review the transcript, then press Send.");
      };
      rec.onerror = (e) => {
        if (voice.current !== rec) return;
        listen(false);
        say(
          e.error === "not-allowed"
            ? "Microphone access denied. Allow access or type instead."
            : "Voice input unavailable. Try again or type instead.",
        );
      };
      rec.onend = () => listen(false);
      say("");
      listen(true);
      rec.start();
    } catch {
      listen(false);
      say("Voice input unavailable. Try again or type instead.");
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!value.trim() || !live || busy || listening) return;
    say("");
    void run(async () => {
      if (ai) {
        const a = await api<Answer>(base + "/ask", { question: value });
        append((h) => [...h, { q: value, ...a }]);
      } else {
        await api(base + "/chat", { text: value });
        await qc.invalidateQueries({ queryKey: ["chat"] });
      }
      set("");
    });
  }
  return (
    <section>
      <h2>{ai ? "Ask the Match" : "Fan chat"}</h2>
      <div
        className="log"
        role="log"
        aria-label={ai ? "Match questions and answers" : "Fan chat messages"}
        tabIndex={0}
        ref={list}
        onScroll={(e) => {
          const t = e.currentTarget;
          following.current =
            t.scrollHeight - t.scrollTop - t.clientHeight < 60;
        }}
      >
        {ai ? (
          history.length ? (
            history.map((v, i) => (
              <div key={i}>
                <p>{v.q}</p>
                <b>{v.answer}</b> <small>Ball #{v.seq}</small>
              </div>
            ))
          ) : (
            <p>
              Ask about this match. Answers use verified scores and player
              statistics.
            </p>
          )
        ) : q.error ? (
          <button onClick={() => q.refetch()}>Retry</button>
        ) : q.data?.chat.length ? (
          q.data.chat.map((m) => (
            <div key={m.id}>
              <span className="chip">{m.name[0]}</span> <b>{m.name}</b>{" "}
              <small>{new Date(m.at).toLocaleTimeString()}</small>
              <div>{m.text}</div>
            </div>
          ))
        ) : (
          <p>
            {q.isPending
              ? "Loading chat…"
              : "Start the conversation. Keep it friendly."}
          </p>
        )}
      </div>
      {ai && (
        <div className="line">
          {[
            "Who scored the most runs?",
            "What is the current score?",
            "How many sixes?",
          ].map((t) => (
            <button key={t} onClick={() => set(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {ai || user ? (
        <form onSubmit={submit}>
          <input
            aria-label={ai ? "Question" : "Message"}
            required
            placeholder={ai ? "Ask about the match…" : "Write a message…"}
            maxLength={ai ? 240 : 280}
            disabled={busy || !live}
            value={value}
            onChange={(e) => set(e.target.value)}
          />
          <div className="line">
            {ai &&
              (import.meta.env.MODE === "android" || SpeechInput ? (
                <button type="button" disabled={!live || busy} onClick={record}>
                  <Mic size={16} />
                  {listening ? "Stop listening" : "Voice"}
                </button>
              ) : (
                <small>Voice unavailable in this browser</small>
              ))}
            <button
              className="btn"
              disabled={!value.trim() || busy || !live || listening}
            >
              <Send size={16} />
              {busy ? (ai ? "Thinking…" : "Moderating…") : "Send"}
            </button>
          </div>
        </form>
      ) : (
        login
      )}
      {message}
      {error}
    </section>
  );
}
