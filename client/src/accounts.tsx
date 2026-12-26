import { useState, useContext, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, Navigate } from "react-router-dom";
import { Context, useTask } from "./fans.js";
import type { Status, Auth, User } from "../../shared/types.js";
import { api, base, qc } from "./feed.js";
type Props = { change: (user?: User) => void };
export function Login({
  signup = false,
  change,
}: Props & { signup?: boolean }) {
  const [visible, toggle] = useState(false),
    { busy, run, error } = useTask(),
    nav = useNavigate();
  const { live } = useContext(Context);
  return (
    <section className="auth">
      <h1>{signup ? "Create account" : "Log in"}</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const body = Object.fromEntries(new FormData(e.currentTarget));
          void run(async () => {
            const v = await api<Auth>(
              "/auth/" + (signup ? "signup" : "login"),
              body,
            );
            sessionStorage.token = v.token;
            change(v.user);
            nav("/match/live");
          });
        }}
      >
        {signup && (
          <label>
            Display name
            <input name="name" required maxLength={40} />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            name="password"
            type={visible ? "text" : "password"}
            required
            minLength={8}
            maxLength={72}
            autoComplete={signup ? "new-password" : "current-password"}
          />
        </label>
        <div className="between">
          <small>8–72 characters</small>
          <button type="button" onClick={() => toggle(!visible)}>
            {visible ? "Hide" : "Show"} password
          </button>
        </div>
        {error}
        <button className="btn" disabled={busy || !live}>
          {signup ? "Sign up" : "Log in"}
        </button>
      </form>
      <Link to={signup ? "/login" : "/signup"}>
        {signup ? "Already a fan? Log in" : "Create account"}
      </Link>
    </section>
  );
}
export function Profile({ change }: Props) {
  const { user, live, toast } = useContext(Context),
    { run, busy, error } = useTask();
  const [on, set] = useState(false);
  const native = import.meta.env.MODE === "android";
  const supported =
    import.meta.env.MODE !== "android" &&
    window.isSecureContext &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window;
  useEffect(() => {
    if (native) {
      const refresh = () => set(!!window.KrikAlerts?.enabled());
      refresh();
      window.addEventListener("krikalerts", refresh);
      return () => window.removeEventListener("krikalerts", refresh);
    }
    if (supported)
      void navigator.serviceWorker.ready
        .then((r) => r.pushManager.getSubscription())
        .then((s) => set(!!s))
        .catch(() => set(false));
  }, [supported, native]);
  if (!user) return <Navigate to="/login" />;
  async function toggle() {
    if (!on && (await Notification.requestPermission()) !== "granted")
      throw Error("Enable notifications in browser settings.");
    const manager = (await navigator.serviceWorker.ready).pushManager;
    if (on) {
      const sub = await manager.getSubscription();
      if (sub) {
        await api("/push/unsubscribe", { endpoint: sub.endpoint }, "DELETE");
        await sub.unsubscribe();
      }
    } else {
      const { key } = await api<{ key: string }>("/push/key");
      if (!key) throw Error("Push keys are not configured.");
      const sub = await manager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      try {
        await api("/push/subscribe", sub);
      } catch (e) {
        await sub.unsubscribe();
        throw e;
      }
    }
    set(!on);
    toast("Wicket alerts updated");
  }
  return (
    <section className="auth">
      <h1>{user.name}</h1>
      <p>
        {user.email} · {user.role}
      </p>
      {native ? (
        <>
          <button
            disabled={!on && !live}
            onClick={() => {
              const seq = JSON.parse(localStorage.snapshot || "{}").s?.seq;
              if (on) location.assign("krikbuzz://disable");
              else if (Number.isSafeInteger(seq))
                location.assign("krikbuzz://enable/" + seq);
              else toast("Wait for a live score and retry.");
            }}
          >
            {on ? "Disable" : "Enable"} wicket alerts
          </button>
          <small>
            Device alerts stay on after logout. Allow notifications in Android
            settings. Background checks may be delayed.
          </small>
          {on && (
            <button onClick={() => location.assign("krikbuzz://test")}>
              Send test notification
            </button>
          )}
        </>
      ) : supported ? (
        <button disabled={busy || !live} onClick={() => run(toggle)}>
          {on ? "Disable" : "Enable"} wicket alerts
        </button>
      ) : (
        <p>Push unavailable on this device.</p>
      )}
      {!native && on && (
        <button
          disabled={busy || !live}
          onClick={() =>
            run(async () => {
              const sub = await (
                await navigator.serviceWorker.ready
              ).pushManager.getSubscription();
              if (!sub) {
                set(false);
                throw Error("Enable alerts again.");
              }
              await api("/push/test", { endpoint: sub.endpoint });
              toast(
                "Push service accepted the test. Check your notifications.",
              );
            })
          }
        >
          Send test notification
        </button>
      )}
      {error}
      <button
        className="btn"
        disabled={busy || !live}
        onClick={() =>
          run(async () => {
            await api("/auth/logout", {});
            delete sessionStorage.token;
            change();
            qc.clear();
          })
        }
      >
        Log out
      </button>
    </section>
  );
}
export function Admin() {
  const { user, live, toast } = useContext(Context),
    { run, busy, error } = useTask();
  const allowed = user?.role === "admin";
  const q = useQuery({
    queryKey: ["admin"],
    enabled: allowed,
    queryFn: () => api<Status>("/admin/status"),
    refetchInterval: 3000,
  });
  if (!allowed) return <section>Administrator access required.</section>;
  const d = q.data;
  return (
    <section>
      <h1>Admin dashboard · demo</h1>
      {d ? (
        <>
          <p>
            Simulator {d.simulator ? "on" : "off"} · Ball #{d.seq} · {d.clients}{" "}
            clients
          </p>
          <p>
            PostgreSQL {d.database ? "online" : "offline"} · Redis{" "}
            {d.redis ? "online" : "offline"} · AI {d.ai} · {d.pending} pending
            jobs
          </p>
          <h3>Moderation</h3>
          {d.counts.map((c) => (
            <p key={c.decision}>
              {c.decision} {c.count}
            </p>
          ))}
          <button
            className="btn"
            disabled={!live || busy}
            onClick={() =>
              run(async () => {
                await api(base + "/simulate", {});
                await q.refetch();
                toast("Delivery recorded");
              })
            }
          >
            Simulate next delivery
          </button>
        </>
      ) : q.error ? (
        <button onClick={() => q.refetch()}>Retry</button>
      ) : (
        "Loading…"
      )}
      {error}
    </section>
  );
}
