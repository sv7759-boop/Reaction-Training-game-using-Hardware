import { useEffect, useRef, useState } from "react";
import { Flag, Play, RotateCcw, LogOut, Trophy, Timer } from "lucide-react";
import { motion } from "framer-motion";
import { colors, inks, type Mode, type Settings, type Match } from "./model";
type Phase =
  | "idle"
  | "countdown"
  | "wait"
  | "sequence"
  | "go"
  | "result"
  | "over";
type Attempt = { ms: number; valid: boolean; error?: number; label: string };
export default function Game({
  mode,
  settings: s,
  onExit,
  onFinish,
}: {
  mode: Mode;
  settings: Settings;
  onExit: () => void;
  onFinish: (m: Match) => void;
}) {
  const [phase, change] = useState<Phase>("idle"),
    [round, setRound] = useState(1),
    [count, setCount] = useState(3),
    [signal, setSignal] = useState(-1),
    [target, setTarget] = useState(20),
    [distance, setDistance] = useState([10, 10]),
    [score, setScore] = useState([0, 0]),
    [message, setMessage] = useState(""),
    [feedback, setFeedback] = useState(["", ""]),
    [times, setTimes] = useState<number[][]>([[], []]);
  const timers = useRef<number[]>([]),
    stage = useRef<Phase>("idle"),
    start = useRef(0),
    sequence = useRef<number[]>([]),
    progress = useRef([0, 0]),
    attempt = useRef<(Attempt | null)[]>([null, null]),
    audio = useRef<AudioContext | null>(null);
  const level = ["Relaxed", "Standard", "Expert"].indexOf(s.difficulty);
  function phaseTo(v: Phase) {
    stage.current = v;
    change(v);
  }
  function later(fn: () => void, ms: number) {
    timers.current.push(window.setTimeout(fn, ms));
  }
  function clear() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }
  useEffect(
    () => () => {
      clear();
      void audio.current?.close();
    },
    [],
  );
  function tone(freq: number) {
    if (!s.sound) return;
    try {
      const a = audio.current ?? (audio.current = new AudioContext());
      const o = a.createOscillator(),
        g = a.createGain();
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.045, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.1);
      o.connect(g);
      g.connect(a.destination);
      o.start();
      o.stop(a.currentTime + 0.1);
    } catch {}
  }
  function begin(n: number) {
    clear();
    setRound(n);
    attempt.current = [null, null];
    progress.current = [0, 0];
    setFeedback(["", ""]);
    setSignal(-1);
    setTarget(12 + Math.floor(Math.random() * (18 + Math.max(0, level) * 10)));
    setDistance([10, 10]);
    phaseTo("countdown");
    setCount(3);
    tone(350);
    later(() => setCount(2), 650);
    later(() => setCount(1), 1300);
    sequence.current = Array.from(
      {
        length:
          mode.id === "memory" ? 2 + Math.max(0, level) + Math.min(n, 3) : 1,
      },
      () => Math.floor(Math.random() * 4),
    );
    later(() => phaseTo("wait"), 1950);
    later(
      () => {
        function go() {
          start.current = performance.now();
          phaseTo("go");
          tone(820);
          setSignal(mode.id === "reflex" ? sequence.current[0] : -1);
        }
        if (mode.id === "memory") {
          phaseTo("sequence");
          const pace = 850 - Math.max(0, level) * 130;
          sequence.current.forEach((c, i) => {
            later(() => setSignal(c), i * pace);
            later(() => setSignal(-1), i * pace + pace * 0.7);
          });
          later(go, sequence.current.length * pace);
        } else go();
      },
      2350 + Math.random() * (850 + Math.max(0, level) * 650),
    );
  }
  function finish(p: number, a: Attempt) {
    attempt.current[p] = a;
    setFeedback((f) => f.map((v, i) => (i === p ? a.label : v)));
    const both = attempt.current;
    if (both.some((x) => !x)) return;
    const [l, r] = both as Attempt[];
    const compare = (v: Attempt) =>
      !v.valid ? Infinity : mode.id === "precision" ? v.error! : v.ms;
    const winner =
      compare(l) === compare(r) ? -1 : compare(l) < compare(r) ? 0 : 1;
    const scores = score.map((v, i) => v + Number(i === winner)),
      timings = times.map((v, i) => (both[i]!.valid ? [...v, both[i]!.ms] : v));
    clear();
    setScore(scores);
    setTimes(timings);
    setMessage(
      winner === -1 ? "Round tied" : s.names[winner] + " wins the round",
    );
    phaseTo(round === s.rounds ? "over" : "result");
    if (round === s.rounds)
      onFinish({
        id: Date.now(),
        mode: mode.name,
        names: [...s.names],
        scores,
        times: timings,
        simulated: true,
      });
  }
  function input(p: number, c: number) {
    const state = stage.current;
    if (
      !s.simulation ||
      attempt.current[p] ||
      !["countdown", "wait", "sequence", "go"].includes(state)
    )
      return;
    const ms = Math.round(performance.now() - start.current);
    if (state !== "go") {
      finish(p, { ms: 0, valid: false, label: "False start" });
      return;
    }
    if (mode.id === "memory" || mode.id === "reflex") {
      if (c !== sequence.current[progress.current[p]]) {
        finish(p, { ms, valid: false, label: "Incorrect color" });
        return;
      }
      progress.current[p]++;
      if (progress.current[p] < sequence.current.length) {
        setFeedback((f) =>
          f.map((v, i) =>
            i === p ? progress.current[p] + " / " + sequence.current.length : v,
          ),
        );
        return;
      }
    }
    const error = Math.abs(distance[p] - target);
    finish(p, {
      ms,
      valid: true,
      error,
      label:
        mode.id === "precision"
          ? error + " cm off · " + ms + " ms"
          : ms + " ms",
    });
  }
  const handler = useRef(input);
  handler.current = input;
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        ["INPUT", "SELECT"].includes((e.target as HTMLElement).tagName)
      )
        return;
      const k = "asdfjkl;".indexOf(e.key.toLowerCase());
      if (
        k >= 0 &&
        e.key.length === 1 &&
        (mode.id === "reflex" || mode.id === "memory" || k % 4 === 0)
      ) {
        e.preventDefault();
        handler.current(k < 4 ? 0 : 1, k % 4);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [mode]);
  function restart() {
    clear();
    setScore([0, 0]);
    setTimes([[], []]);
    setMessage("");
    begin(1);
  }
  const active = !["idle", "result", "over"].includes(phase);
  return (
    <div className="game surface">
      <div className="flexline">
        <span className="micro">
          <Flag size={15} /> ROUND {round} / {s.rounds}
        </span>
        <button className="ghost" onClick={onExit}>
          <LogOut size={15} /> Exit arena
        </button>
      </div>
      <div className="scoreline">
        {s.names.map((name, i) => (
          <div key={i} className={"score team" + i}>
            <small>PLAYER 0{i + 1}</small>
            <h3>{name}</h3>
            <strong>{score[i]}</strong>
            <span>
              <Timer size={14} /> Best{" "}
              {times[i].length ? Math.min(...times[i]) + " ms" : "—"}
            </span>
          </div>
        ))}
      </div>
      <div className="signal" aria-live="polite">
        <small>{s.simulation ? "BROWSER SIMULATION" : "HARDWARE MODE"}</small>
        <motion.h2
          key={phase + count + signal}
          initial={s.animation ? { scale: 0.94 } : false}
          animate={{ scale: 1 }}
          style={{ color: signal >= 0 ? inks[signal] : undefined }}
        >
          {phase === "idle"
            ? "Ready to play?"
            : phase === "countdown"
              ? count
              : phase === "wait"
                ? "WAIT"
                : phase === "sequence"
                  ? signal < 0
                    ? "·"
                    : colors[signal]
                  : phase === "go"
                    ? mode.id === "reflex"
                      ? "GO · " + colors[signal]
                      : mode.id === "precision"
                        ? "GO · " + target + " CM"
                        : "GO"
                    : phase === "over"
                      ? score[0] === score[1]
                        ? "Match tied"
                        : s.names[score[0] > score[1] ? 0 : 1] + " wins!"
                      : message}
        </motion.h2>
        <p>
          {!s.simulation
            ? "Hardware mode supports component diagnostics. Enable simulation in Settings to play."
            : phase === "over"
              ? message
              : mode.desc}
        </p>
      </div>
      <div className="pads">
        {s.names.map((n, p) => (
          <div key={p}>
            <small>{n} · Controls</small>
            {feedback[p] && (
              <strong className="readout" aria-live="polite">
                {feedback[p]}
              </strong>
            )}
            {mode.id === "precision" && (
              <label>
                Hand distance · {distance[p]} cm
                <input
                  type="range"
                  min="3"
                  max="55"
                  value={distance[p]}
                  onChange={(e) =>
                    setDistance((v) =>
                      v.map((d, i) => (i === p ? +e.target.value : d)),
                    )
                  }
                />
              </label>
            )}
            <div className="buttons">
              {(mode.id === "reflex" || mode.id === "memory"
                ? colors
                : [mode.id === "quick" ? "Break beam" : "Lock distance"]
              ).map((v, c) => (
                <button
                  disabled={!active || !!attempt.current[p]}
                  style={{ borderBottomColor: inks[c] }}
                  key={v}
                  onClick={() => input(p, c)}
                >
                  {v} <kbd>{"ASDFJKL;"[4 * p + c]}</kbd>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="actions">
        {!active && (
          <button
            className="primary"
            disabled={!s.simulation}
            onClick={() => (phase === "result" ? begin(round + 1) : restart())}
          >
            {phase === "over" ? <Trophy /> : <Play />}
            {phase === "idle"
              ? "Start match"
              : phase === "result"
                ? "Next round"
                : "Play again"}
          </button>
        )}
        {phase !== "idle" && phase !== "over" && (
          <button className="ghost" onClick={restart}>
            <RotateCcw /> Restart match
          </button>
        )}
      </div>
    </div>
  );
}

