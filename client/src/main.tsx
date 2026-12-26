import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef } from "react";
import { BrowserRouter, Link, NavLink, useLocation } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Sun, Moon, CircleUserRound } from "lucide-react";
import { Hero, Players, Stream, Recap } from "./score.js";
import { Context, Talk, Board, Predict } from "./fans.js";
import { Admin, Login, Profile } from "./accounts.js";
import { api, qc, useFeed } from "./feed.js";
import type { User } from "../../shared/types.js";
import "./style.css";
const tabs = {
  live: "Live",
  scorecard: "Scorecard",
  predictions: "Predictions",
  leaderboard: "Leaderboard",
  chat: "Chat",
  ask: "Ask AI",
};
function App() {
  const { feed, status, retry, missed, dismiss } = useFeed(),
    live = status === "Live";
  const [light, toggle] = useState(localStorage.theme === "light");
  const [user, change] = useState<User>(),
    [notice, toast] = useState("");
  const { pathname: path } = useLocation(),
    home = path === "/",
    tab = path.split("/")[2];
  const previousPath = useRef(path);
  useEffect(() => {
    const label = path.startsWith("/match/")
      ? tabs[tab as keyof typeof tabs]
      : path.slice(1);
    document.title =
      (label ? label[0].toUpperCase() + label.slice(1) : "Match centre") +
      " | Krikbuzz Live";
    if (previousPath.current !== path) {
      document.getElementById("main")?.focus({ preventScroll: true });
      previousPath.current = path;
    }
    window.scrollTo(0, 0);
  }, [path]);
  useEffect(() => {
    const timer = setTimeout(() => toast(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const expire = () => {
      delete sessionStorage.token;
      change(undefined);
      toast("Session ended. Log in again.");
      qc.clear();
    };
    window.addEventListener("expired", expire);
    if (sessionStorage.token && !user && live)
      void api<{ user: User }>("/auth/me")
        .then((d) => change(d.user))
        .catch(() => {});
    return () => window.removeEventListener("expired", expire);
  }, [live, user]);
  function centre() {
    if (!feed)
      return <section className="skeleton">Connecting to the match…</section>;
    const { s, balls } = feed,
      c = s.card;
    const panels: Record<string, React.ReactNode> = {
      live: (
        <>
          {!c.finished && <Players c={c} />}
          <Stream balls={balls} home={false} />
        </>
      ),
      scorecard: (
        <>
          <Players c={c} full />
          {s.first && <Players c={s.first} full />}
        </>
      ),
      predictions: <Predict s={s} />,
      leaderboard: <Board />,
      chat: <Talk key="chat" />,
      ask: <Talk key="ask" ai />,
    };
    return (
      <>
        <div className="between">
          <h1>{home ? "Featured match" : "Match centre"}</h1>
          <small>
            #{s.seq} · Updated{" "}
            {balls.length
              ? new Date(balls.at(-1)!.at).toLocaleTimeString()
              : "–"}
          </small>
        </div>
        <div className="layout">
          <div className="stack">
            <Hero s={s} home={home} />
            {home ? (
              <Stream balls={balls} home />
            ) : (
              <>
                <nav className="tabs" aria-label="Match">
                  {Object.entries(tabs).map(([k, v]) => (
                    <NavLink key={k} to={"/match/" + k}>
                      {v}
                    </NavLink>
                  ))}
                </nav>
                {panels[tab] || panels.live}
              </>
            )}
          </div>
          <aside className="stack">
            {home || tab === "live" ? (
              <PlayersOrPredict home={home} s={s} />
            ) : null}
            {tab === "predictions" ? (
              <Board />
            ) : !home && tab !== "live" ? (
              <Predict s={s} />
            ) : null}
            <Recap />
            {home && <Predict s={s} />}
            {s.lastResult && (
              <section>
                <h2>Last result</h2>
                {s.lastResult}
              </section>
            )}
          </aside>
        </div>
      </>
    );
  }
  return (
    <Context.Provider value={{ user, live, toast }}>
      <div className={light ? "app light" : "app"}>
        <a className="skip-content" href="#main">
          Skip to main content
        </a>
        <header>
          <div className="wrap">
            <Link to="/" className="brand">
              <img src="/cricket-ball.svg" width="36" height="36" alt="" />
              Krikbuzz <em>Live</em>
            </Link>
            <nav aria-label="Primary">
              <NavLink to="/">Home</NavLink>
              <NavLink to="/match/live">Live Matches</NavLink>
              <NavLink to="/match/predictions">Predictions</NavLink>
              <NavLink to="/match/leaderboard">Leaderboard</NavLink>
              <NavLink to="/match/ask">Ask the Match</NavLink>
              {user?.role === "admin" && <NavLink to="/admin">Admin</NavLink>}
            </nav>
            <div className="tools">
              <button
                aria-label="Switch theme"
                onClick={() => {
                  localStorage.theme = light ? "dark" : "light";
                  toggle(!light);
                }}
              >
                {light ? <Moon /> : <Sun />}
              </button>
              <Link to={user ? "/profile" : "/login"}>
                <CircleUserRound size={19} />
                {user ? "Profile" : "Log in"}
              </Link>
            </div>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="wrap">
          <div className="between">
            <span className={"status " + (live ? "ok" : "")} role="status">
              {status}
            </span>
            <small>SIMULATED CRICKET</small>
            {import.meta.env.MODE === "android" && (
              <button
                type="button"
                onClick={() => location.assign("krikbuzz://server")}
              >
                Server settings
              </button>
            )}
          </div>
          {missed > 0 && live && (
            <div className="between" role="status">
              <span>
                {missed} {missed === 1 ? "wicket" : "wickets"} while
                disconnected
              </span>
              <button onClick={dismiss}>Dismiss</button>
            </div>
          )}
          {!live && (
            <p>
              Scores may be stale. Online actions paused.{" "}
              <button onClick={retry}>Retry</button>
            </p>
          )}
          {path === "/login" || path === "/signup" ? (
            <Login key={path} change={change} signup={path === "/signup"} />
          ) : path === "/profile" ? (
            <Profile change={change} />
          ) : path === "/admin" ? (
            <Admin />
          ) : (
            centre()
          )}
        </main>
        {notice && (
          <div role="status" className="toast">
            {notice}
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
function PlayersOrPredict({
  home,
  s,
}: {
  home: boolean;
  s: import("../../shared/types.js").State;
}) {
  return home ? (
    <Players c={s.card} full={s.card.finished} />
  ) : (
    <Predict s={s} />
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={qc}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
if (import.meta.env.MODE !== "android" && "serviceWorker" in navigator)
  void navigator.serviceWorker.register("/sw.js");
