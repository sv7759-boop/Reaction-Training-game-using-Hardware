import { useState } from "react";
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
import { GPIO } from "./gpio";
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
          <Cable /> {d.connected ? "Disconnect" : "Connect device"}
        </button>
      </section>
    </div>
  );
}
export function Diagnostics({ s, d }: { s: Settings; d: Device }) {
  const [bits, setBits] = useState<Record<string, boolean>>({}),
    [cm, setCm] = useState(24),
    [raw, setRaw] = useState("");
  function test(id: string) {
    setBits({ ...bits, [id]: !bits[id] });
    d.add("SIM", id + " " + (!bits[id] ? "active" : "idle"));
  }
  function probes(labels: string[], pins: number[], prefix: string) {
    return (
      <div className="probes">
        {labels.map((v, i) => {
          const id = prefix + " " + v;
          return (
            <button
              key={v}
              disabled={!s.simulation}
              aria-pressed={s.simulation && !!bits[id]}
              className={s.simulation && bits[id] ? "lit" : ""}
              onClick={() => test(id)}
            >
              <i style={{ background: inks[i % 4] }} />
              {v}
              <small>GPIO {pins[i]}</small>
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <>
      <div className="station-grid">
        <section className="surface">
          <h2>
            <Activity /> Controller inputs
          </h2>
          {(["player1", "player2"] as const).map((key, i) => (
            <div key={key}>
              <h3 className="subsection">{s.names[i]}</h3>
              {probes(colors, Object.values(GPIO[key]), key)}
            </div>
          ))}
        </section>
        <section className="surface">
          <h2>
            <Radio /> Output & proximity
          </h2>
          <h3 className="subsection">Shared LEDs</h3>
          {probes(colors, Object.values(GPIO.leds), "LED")}
          <h3 className="subsection">Infrared detection</h3>
          {probes(["Player 1 IR", "Player 2 IR"], Object.values(GPIO.ir), "IR")}
        </section>
        <section className="surface">
          <h2>
            <ScanLine /> Ultrasonic distance
          </h2>
          <strong className="reading">
            {s.simulation ? cm : "—"} <small>cm</small>
          </strong>
          <div className="distance">
            <i style={{ width: (s.simulation ? cm : 0) + "%" }} />
          </div>
          <label className="field">
            {s.simulation
              ? "Simulated hand position"
              : "Awaiting firmware telemetry"}
            <input
              disabled={!s.simulation}
              type="range"
              min={2}
              max={100}
              value={cm}
              onChange={(e) => setCm(+e.target.value)}
              onPointerUp={() =>
                d.add("SIM", "Ultrasonic reading " + cm + " cm")
              }
            />
          </label>
        </section>
        <section className="surface">
          <h2>
            <Cable /> Device interface
          </h2>
          <p>
            {d.connected ? "Serial port open" : "ESP32 disconnected"} · 115200
            baud
          </p>
          <p>
            {s.simulation
              ? "Test controls generate local simulation events."
              : "Live component decoding and LED commands await firmware integration."}
          </p>
          <button className="ghost" disabled={d.busy} onClick={d.toggle}>
            {d.connected ? "Disconnect" : "Connect device"}
          </button>
        </section>
      </div>
      <section className="surface monitor">
        <div className="flexline">
          <h2>
            <Terminal /> Serial monitor
          </h2>
          <button className="ghost" onClick={d.clear}>
            <Trash2 size={14} />
            Clear log
          </button>
        </div>
        <small>
          RX {d.rx} chunks · TX {d.tx} writes
        </small>
        <div className="log">
          {d.log.length
            ? d.log.map((l, i) => (
                <div key={i}>
                  {l.time} [{l.dir}] {l.text}
                </div>
              ))
            : "No serial traffic recorded."}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void d.send(raw);
            setRaw("");
          }}
        >
          <input
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder="Raw serial text"
            aria-label="Raw serial text"
          />
          <button className="ghost" disabled={!d.connected || !raw}>
            Send
          </button>
        </form>
      </section>
    </>
  );
}
export function Stats({ history }: { history: Match[] }) {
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
      <p className="stats-note">Browser simulation results</p>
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
              aria-label="Simulated reaction times in milliseconds"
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
              Finish a simulated match to chart your response times.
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
              <small>{new Date(m.id).toLocaleDateString()} · Simulated</small>
            </div>
          ))
        ) : (
          <p className="empty">No completed matches yet.</p>
        )}
      </section>
    </>
  );
}
