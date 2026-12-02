import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  AudioLines,
  BarChart3,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircuitBoard,
  Cpu,
  Crosshair,
  Gamepad2,
  Grid2X2,
  Layers3,
  Menu,
  Monitor,
  Play,
  ScanLine,
  Settings2,
  SlidersHorizontal,
  Terminal,
  Usb,
  X,
  Zap,
} from "lucide-react";
import { MotionConfig, motion } from "framer-motion";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800-italic.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import Hardware from "./Hardware";
import Game from "./Game";
import HardwareGame from "./HardwareGame";
import Diagnostics from "./Diagnostics";
import { SettingsPage, Stats } from "./Station";
import { useDevice } from "./serial";
import {
  defaults,
  modes,
  read,
  save,
  type Mode,
  type Match,
  type Settings,
} from "./model";
const pages = [
  "Overview",
  "Game Arena",
  "Hardware Connections",
  "Hardware Diagnostics",
  "Statistics",
  "Settings",
];
const icons = [Grid2X2, Gamepad2, CircuitBoard, Activity, BarChart3, Settings2];
const modeIcons = [Zap, Layers3, Crosshair, ScanLine];
const accents = ["#50e5f3", "#b799ff", "#ffb266", "#bded6c"];
function Mark() {
  return (
    <svg viewBox="0 0 48 44" aria-hidden="true">
      <path
        fill="currentColor"
        d="M2 40 21 4h24L33 26h-7l6 14H20l-6-14 6-10h9l2-4h-5L11 40z"
      />
    </svg>
  );
}
function Cards({ play }: { play: (m: Mode) => void }) {
  return (
    <>
      <div className="section-head">
        <div>
          <Gamepad2 />
          <h2>Game modes</h2>
          <span className="number">04</span>
        </div>
        <span className="micro selection">SELECT A CHALLENGE</span>
      </div>
      <div className="cards">
        {modes.map((m, i) => {
          const Icon = modeIcons[i];
          return (
            <article
              key={m.id}
              className="mode-card"
              style={{ "--accent": accents[i] } as React.CSSProperties}
            >
              <div className="art">
                <div className="mode-tag">
                  <Icon size={12} /> MODE 0{i + 1}
                </div>
                <img src={"/art/" + m.id + ".svg"} alt="" />
                <i />
              </div>
              <div className="card-body">
                <small>{m.type}</small>
                <h3>{m.name}</h3>
                <p>{m.desc}</p>
                <div className="gear">
                  <Cpu size={14} />
                  {m.gear}
                </div>
                <div className="card-foot">
                  <span className="difficulty">
                    <i />
                    {m.difficulty}
                  </span>
                  <button onClick={() => play(m)} aria-label={"Play " + m.name}>
                    <Play size={12} fill="currentColor" /> Play
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
function App() {
  const [page, setPage] = useState(0),
    [collapsed, collapse] = useState(false),
    [mobile, openMobile] = useState(false),
    [mode, setMode] = useState<Mode | null>(null),
    [s, set] = useState<Settings>(() => ({
      ...defaults,
      ...read("settings", defaults),
    })),
    [history, record] = useState<Match[]>(() => read("history", []));
  const d = useDevice();
  useEffect(() => save("settings", s), [s]);
  useEffect(() => save("history", history), [history]);
  function nav(n: number) {
    setPage(n);
    setMode(null);
    openMobile(false);
    window.scrollTo(0, 0);
  }
  function play(m: Mode) {
    nav(1);
    setMode(m);
  }
  const title = [
    "Arena overview",
    mode?.name || "Game arena",
    "Hardware connections",
    "Hardware diagnostics",
    "Statistics",
    "Settings",
  ][page];
  return (
    <MotionConfig reducedMotion={s.animation ? "user" : "always"}>
      <div
        className={
          "shell " +
          (collapsed ? "collapsed " : "") +
          (mobile ? "open " : "") +
          (!s.animation ? "still" : "")
        }
      >
        {mobile && (
          <button
            className="scrim"
            aria-label="Close menu"
            onClick={() => openMobile(false)}
          />
        )}
        <aside>
          <div className="brand">
            <Mark />
            <div>
              REACTION<span>ARENA</span>
            </div>
          </div>
          <div className="nav-label">WORKSPACE</div>
          <nav>
            {pages.map((p, i) => {
              const I = icons[i];
              return (
                <button
                  key={p}
                  title={p}
                  className={page === i ? "active" : ""}
                  onClick={() => nav(i)}
                >
                  <I />
                  <span>{p}</span>
                  {i === page && <i />}
                </button>
              );
            })}
          </nav>
          <div className="rail-bottom">
            <div className="device-box">
              <div>
                <Cpu />
                <b>ESP32 device</b>
              </div>
              <small>
                <i className={"dot " + (d.connected ? "green" : "")} />
                {d.state}
              </small>
              <button
                onClick={d.toggle}
                disabled={d.busy}
                title="Serial connection"
              >
                <Usb size={16} />
                <span>
                  {d.busy ? "Connecting…" : d.label}
                </span>
              </button>
            </div>
            <button
              className="collapse"
              aria-label="Toggle sidebar"
              onClick={() => collapse(!collapsed)}
            >
              {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
              <span>Collapse sidebar</span>
            </button>
          </div>
        </aside>
        <main>
          <header>
            <div>
              <button
                className="menu"
                aria-label="Toggle navigation"
                onClick={() =>
                  window.innerWidth <= 760
                    ? openMobile(!mobile)
                    : collapse(!collapsed)
                }
              >
                <Menu size={18} />
              </button>
              <span>Workspace</span>
              <ChevronRight size={13} />
              <b>{pages[page]}</b>
            </div>
            <div className="topstatus">
              <i className="dot green" /> Browser console ready
            </div>
          </header>
          <motion.div
            className="content"
            key={page + "-" + (mode?.id || "")}
            initial={s.animation ? { opacity: 0.15, y: 5 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="page-title">
              <div>
                <div className="eyebrow">
                  <i />{" "}
                  {
                    [
                      "COMMAND CENTER",
                      "COMPETITION",
                      "ASSEMBLY GUIDE",
                      "TEST BENCH",
                      "PERFORMANCE",
                      "CONFIGURATION",
                    ][page]
                  }
                </div>
                <h1>{title}</h1>
              </div>
              <span className="sim">
                <Monitor size={14} />
                {s.simulation ? "Simulation mode" : "Hardware mode"}
              </span>
            </div>
            {page === 0 && (
              <>
                <div className="match-banner">
                  <div className="banner-top">
                    <span>
                      <Crosshair size={14} /> HEAD-TO-HEAD
                    </span>
                    <span className="match-format">LOCAL MULTIPLAYER</span>
                  </div>
                  <div className="contenders">
                    {s.names.map((n, i) => (
                      <div key={i} className={"pilot pilot" + i}>
                        <div className="pilot-copy">
                          <small>CONTENDER 0{i + 1}</small>
                          <h2>{n}</h2>
                          <span>
                            <i className="dot" />
                            {s.simulation ? "Ready" : "Standby"}
                          </span>
                        </div>
                        <img
                          src={"/art/p" + (i + 1) + ".svg"}
                          alt={"Armored player " + (i + 1) + " helmet"}
                        />
                      </div>
                    ))}
                    <div className="vs">
                      <span>VS</span>
                    </div>
                  </div>
                  <div className="banner-edge" />
                </div>
                <div className="checks">
                  <div>
                    <div className="square">
                      <Cpu />
                    </div>
                    <div>
                      <small>ESP32 CONNECTION</small>
                      <b>
                        <i className={"dot " + (d.connected ? "green" : "")} />
                        {d.state}
                      </b>
                    </div>
                  </div>
                  <div>
                    <div className="square">
                      <CircuitBoard />
                    </div>
                    <div>
                      <small>HARDWARE READINESS</small>
                      <b>
                        <i className="dot amber" />
                        Unverified
                      </b>
                    </div>
                  </div>
                  <div>
                    <div className="square lime">
                      <SlidersHorizontal />
                    </div>
                    <div>
                      <small>GAME ENVIRONMENT</small>
                      <b>
                        <i className="dot green" />
                        {s.simulation ? "Simulation active" : "Hardware mode"}
                      </b>
                    </div>
                  </div>
                </div>
                <Cards play={play} />
              </>
            )}
            {page === 1 &&
              (mode ? (
                s.simulation ? <Game
                  mode={mode}
                  settings={s}
                  onExit={() => nav(1)}
                  onFinish={(m) => record((v) => [...v, m])}
                /> : <HardwareGame
                  mode={mode}
                  settings={s}
                  device={d}
                  onExit={() => nav(1)}
                  onFinish={(m) => record((v) => [...v, m])}
                />
              ) : (
                <Cards play={play} />
              ))}
            {page === 2 && <Hardware />}
            {page === 3 && <Diagnostics key={String(s.simulation) + String(d.connected)} s={s} d={d} changeMode={() => set({...s, simulation: !s.simulation})} />}{" "}
            {page === 4 && <Stats history={history} simulation={s.simulation} />}{" "}
            {page === 5 && <SettingsPage s={s} set={set} d={d} />}
            <footer>
              <span>
                <AudioLines size={14} /> REACTION ARENA
              </span>
              <span>ESP32 CONTROL CONSOLE</span>
            </footer>
          </motion.div>
        </main>
        {d.error && (
          <div role="alert" className="toast">
            <Terminal />
            {d.error}
            <button aria-label="Dismiss error" onClick={d.clearError}>
              <X />
            </button>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

