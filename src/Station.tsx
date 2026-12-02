
import {
  Activity,
  Cable,
  Radio,
  ScanLine,
  Terminal,
  Trash2,
  Trophy,
  Timer,
  BarChart3,
  Medal,
} from "lucide-react";
import type { Device } from "./serial";
import { colors, inks, type Match, type Settings } from "./model";

export function SettingsPage({
  s,
  set,
  d,
}: {
  s: Settings;
  set: (x: Settings) => void;
  d: Device;
}) {
  const update = (k: keyof Settings, v: unknown) => set({ ...s, [k]: v });
  return (
    <div className="station-grid">
      <section className="surface">
        <h2>Match configuration</h2>
        {s.names.map((name, i) => (
          <label key={i} className="field">
            Player {i + 1} name
            <input
              maxLength={18}
              value={name}
              onBlur={() => {
                if (!name.trim())
                  update(
                    "names",
                    s.names.map((v, j) => (i === j ? "Player " + (j + 1) : v)),
                  );
              }}
              onChange={(e) =>
                update(
                  "names",
                  s.names.map((v, j) => (i === j ? e.target.value : v)),
                )
              }
            />
          </label>
        ))}
        <label className="field">
          Rounds per match
          <select
            value={s.rounds}
            onChange={(e) => update("rounds", +e.target.value)}
          >
            {[1, 2, 3, 4, 5, 7, 9].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Difficulty
          <select
            value={s.difficulty}
            onChange={(e) => update("difficulty", e.target.value)}
          >
            {["Relaxed", "Standard", "Expert"].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </section>
      <section className="surface">
        <h2>Console preferences</h2>
        {(["sound", "animation", "simulation"] as const).map((k, i) => (
          <div className="setting" key={k}>
            <span>
              {["Game sounds", "Interface animations", "Browser simulation"][i]}
            </span>
            <button
              aria-label={k}
              role="switch"
              aria-checked={s[k]}
              onClick={() => update(k, !s[k])}
              className={"switch " + (s[k] ? "on" : "")}
            >
              <i />
            </button>
          </div>
        ))}
        <h3 className="subsection">
          <Cable /> Serial connection
        </h3>
        <p>ESP32-WROOM-32 · 115200 baud</p>
        <button className="ghost" disabled={d.busy} onClick={d.toggle}>
          <Cable /> {d.label}
        </button>
      </section>
    </div>
  );
}
export function Stats({ history: matches, simulation }: { history: Match[]; simulation: boolean }) {
  const history = matches.filter(match => match.simulated === simulation);
  const all = history.flatMap((m) => m.times.flat()),
    avg = (a: number[]) =>
      a.length
        ? Math.round(a.reduce((s, v) => s + v, 0) / a.length) + " ms"
        : "—",
    best = (a: number[]) => (a.length ? Math.min(...a) + " ms" : "—");
  const points = history.slice(-20).flatMap((m) => m.times.flat()),
    max = Math.max(...points, 1);
  return (
    <>
      <p className="stats-note">{simulation ? "Browser simulation results" : "ESP32 hardware results"}</p>
      <div className="metrics">
        {[
          [Timer, "Average reaction", avg(all)],
          [Medal, "Personal best", best(all)],
          [Trophy, "Completed matches", history.length],
        ].map(([Icon, label, value], i) => {
          const I = Icon as typeof Timer;
          return (
            <div className="surface" key={i}>
              <I />
              <small>{String(label)}</small>
              <strong>{String(value)}</strong>
            </div>
          );
        })}
      </div>
      <div className="station-grid">
        <section className="surface">
          <h2>
            <Activity /> Reaction-time history
          </h2>
          {points.length ? (
            <svg
              viewBox="0 0 420 150"
              aria-label="Reaction times in milliseconds"
              role="img"
            >
              <path d="M8 130H412M8 75H412M8 20H412" stroke="#29333d" />
              <polyline
                fill="none"
                stroke="#b7f55f"
                strokeWidth="2"
                points={points
                  .map(
                    (v, i) =>
                      8 +
                      (i * 400) / Math.max(points.length - 1, 1) +
                      "," +
                      (130 - (v / max) * 110),
                  )
                  .join(" ")}
              />
              {points.map((v, i) => (
                <circle
                  key={i}
                  cx={8 + (i * 400) / Math.max(points.length - 1, 1)}
                  cy={130 - (v / max) * 110}
                  r="2.5"
                  fill="#b7f55f"
                >
                  <title>{v} ms</title>
                </circle>
              ))}
            </svg>
          ) : (
            <p className="empty">
              Finish a match in this mode to chart your response times.
            </p>
          )}
        </section>
        <section className="surface">
          <h2>
            <BarChart3 /> Player comparison
          </h2>
          {[0, 1].map((i) => (
            <div key={i} className="comparison">
              <b>Player {i + 1}</b>
              <span>
                {history.filter((m) => m.scores[i] > m.scores[1 - i]).length} W
                / {history.filter((m) => m.scores[i] < m.scores[1 - i]).length}{" "}
                L
              </span>
              <small>Best {best(history.flatMap((m) => m.times[i]))}</small>
            </div>
          ))}
        </section>
      </div>
      <section className="surface monitor">
        <h2>
          <Trophy /> Match history
        </h2>
        {history.length ? (
          [...history].reverse().map((m) => (
            <div className="history" key={m.id}>
              <b>{m.mode}</b>
              <span>
                {m.names[0]} {m.scores.join(" – ")} {m.names[1]}
              </span>
              <small>{new Date(m.id).toLocaleDateString()}</small>
            </div>
          ))
        ) : (
          <p className="empty">No completed matches yet.</p>
        )}
      </section>
    </>
  );
}

