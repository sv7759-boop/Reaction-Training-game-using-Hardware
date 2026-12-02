import { useEffect, useRef, useState } from "react";
import { Flag, LogOut, Play, Timer } from "lucide-react";
import type { Device } from "./serial";
import type { GameEvent } from "./protocol";
import { colors, inks, type Match, type Mode, type Settings } from "./model";
import { milliseconds, newRound, processHardware, roundWinner, stability, type Attempt } from "./hardwareRound";

let nextId = 0;
type Round = ReturnType<typeof newRound>;

function describe(attempt: Attempt | null, memory: boolean) {
  if (!attempt) return "";
  const accuracy = memory ? attempt.correct + "/" + attempt.total + " correct · " : "";
  if (attempt.status !== "complete") return accuracy + attempt.status;
  const time = milliseconds(attempt.us!) + " ms";
  return attempt.errorTenths !== undefined
    ? (attempt.errorTenths / 10).toFixed(1) + " cm off · " +
      (attempt.spreadTenths! / 10).toFixed(1) + " cm drift · " + time
    : accuracy + time;
}

export default function HardwareGame({ mode, settings, device, onExit, onFinish }: {
  mode: Mode;
  settings: Settings;
  device: Device;
  onExit: () => void;
  onFinish: (match: Match) => void;
}) {
  const [round, showRound] = useState<Round | null>(null);
  const [number, setNumber] = useState(1);
  const [scores, setScores] = useState([0, 0]);
  const [times, setTimes] = useState<number[][]>([[], []]);
  const [summary, setSummary] = useState("");
  const [polarities, setPolarities] = useState([false, false]);
  const live = useRef<Round | null>(null);
  const watchdog = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handler = useRef<(event:GameEvent)=>void>(()=>{});
  const memory = mode.id === "memory", quick = mode.id === "quick", precision = mode.id === "precision";
  const busy = !!round && !["done", "error"].includes(round.phase);
  const switchTurn = precision && round?.phase === "done" && round.turn === 0;
  const finished = round?.phase === "done" && !switchTurn && number === settings.rounds;

  function present(value: Round | null) {
    live.current = value;
    showRound(value);
  }
  function stop() {
    clearTimeout(watchdog.current);
    const value=live.current;
    if(value) device.send("game_stop",{roundId:value.id});
  }

  handler.current = event => {
    const previous = live.current;
    if (!previous) return;
    const next = processHardware(previous, event);
    if (previous === next) return;
    present(next);
    if (next.phase === "error") { stop(); return; }
    if (next.phase !== "done") return;
    stop();
    if (precision && next.turn === 0) return;
    const winner = roundWinner(mode.id, next.attempts);
    const updatedScores = scores.map((score,i) => score + Number(winner === i));
    const updatedTimes = times.map((entries,i) =>
      next.attempts[i]?.us === undefined ? entries : [...entries, milliseconds(next.attempts[i]!.us!)]);
    setScores(updatedScores);
    setTimes(updatedTimes);
    setSummary(winner === -1 ? "Round tied" : settings.names[winner] + " wins the round");
    if (number === settings.rounds) onFinish({
      id: Date.now(), mode:mode.name, names:settings.names,
      scores:updatedScores, times:updatedTimes, simulated:false,
    });
  };

  useEffect(() => {
    const unsubscribe = device.subscribeGame(event => handler.current(event));
    return () => { unsubscribe(); stop(); };
  }, [device.subscribeGame, device.send]);

  useEffect(() => {
    const current = live.current;
    if (device.connected || !current || ["done","error"].includes(current.phase)) return;
    clearTimeout(watchdog.current);
    present({ ...current, phase:"error", message:"Connection lost. Reconnect and start a new match.", color:-1 });
  }, [device.connected]);

  function begin(nextNumber: number, turn = 0) {
    if (!device.connected || !device.board.synced) return;
    const level = Math.max(0, ["Relaxed","Standard","Expert"].indexOf(settings.difficulty));
    const prior = turn === 1 ? live.current : null;
    const target = prior?.target ?? 14 + Math.floor(Math.random()*26);
    const next = newRound(++nextId,mode.id,level,nextNumber,turn,target,polarities,prior?.attempts[0]);
    setNumber(nextNumber);
    setSummary("");
    present(next);
    device.send("game_start",{roundId:next.id,mode:mode.id,level,round:nextNumber,polarities});
    clearTimeout(watchdog.current);
    watchdog.current=setTimeout(()=>{
      const current = live.current;
      if (current?.id !== next.id || current.phase === "done" || current.phase === "error") return;
      stop();
      present({...current,phase:"error",message:"No round result received. Try again.",color:-1});
    },31_000);
  }

  function startMatch() {
    setScores([0,0]); setTimes([[],[]]);
    begin(1);
  }
  function cancel() { stop(); present(null); setScores([0,0]); setTimes([[],[]]); setNumber(1); }

  const latest = round?.readings.at(-1);
  let headline = "Ready to play?";
  if (round?.phase === "arming") headline = "Arming board";
  if (round?.phase === "clear") headline = "Clear both sensors";
  if (round?.phase === "wait") headline = precision ? settings.names[round.turn] + " · Get ready" : "WAIT";
  if (round?.phase === "show") headline = round.color < 0 ? "·" : colors[round.color];
  if (round?.phase === "go") headline = precision ? round.target + " cm" :
    mode.id === "reflex" ? "GO · " + colors[round.color] : "GO";
  if (round?.phase === "done") headline = switchTurn ? "Switch players" : summary;
  if (round?.phase === "error") headline = "Round cancelled";
  if (finished) headline = scores[0] === scores[1] ? "Match tied" : settings.names[scores[0]>scores[1]?0:1] + " wins!";

  const ready = device.connected && device.board.synced;
  return (
    <div className="game surface">
      <div className="flexline">
        <span className="micro"><Flag size={15}/> ROUND {number} / {settings.rounds}</span>
        <button className="ghost" onClick={onExit}><LogOut size={15}/> Exit arena</button>
      </div>
      <div className="scoreline">
        {settings.names.map((name,i)=><div key={i} className={"score team"+i}>
          <small>PLAYER 0{i+1}</small><h3>{name}</h3><strong>{scores[i]}</strong>
          <span><Timer size={14}/> Best {times[i].length?Math.min(...times[i])+" ms":"—"}</span>
        </div>)}
      </div>
      <div className="signal">
        <small>ESP32 HARDWARE · {device.state}</small>
        <h2 aria-live="polite" style={{color:round&&round.color>=0?inks[round.color]:undefined}}>{headline}</h2>
        <p>{round?.message || (!ready ? "Connect and verify the ESP32 to start." :
          switchTurn ? settings.names[1] + " takes the same distance challenge." :
          precision ? "Hold your hand steady and press any of your buttons to lock." : mode.desc)}</p>
        {round?.phase==="go"&&precision&&<div>
          <strong className="reading">{latest?.cm?.toFixed(1)??"—"} <small>cm</small></strong>
          <p>{latest?.cm == null ? "Waiting for a valid echo" : stability(round,latest.us) ? "Stable · press to lock" : "Hold steady"}</p>
        </div>}
      </div>
      <div className="pads">
        {settings.names.map((name,p)=><div key={p}>
          <small>{name}{precision&&busy&&round?.turn===p?" · Active turn":""}</small>
          <div className="buttons">
            {(quick?["IR sensor"]:colors).map((label,i)=>{
              const active=busy&&round?.inputs[quick?p:p*3+i];
              return <span key={label} className={"hardware-input"+(active?" active":"")} style={{borderBottomColor:inks[i]}}>
                {label} · {active?(quick?"Detected":"Pressed"):busy?"Clear":"—"}
              </span>;
            })}
          </div>
          {quick&&!busy&&<label><span>IR detection polarity</span><select
            value={String(polarities[p])}
            onChange={e=>setPolarities(v=>v.map((x,i)=>i===p?e.target.value==="true":x))}
          ><option value="false">Active LOW</option><option value="true">Active HIGH</option></select></label>}
          {memory&&round&&!round.attempts[p]&&<small>{round.progress[p]} / {round.sequence.length} correct</small>}
          {round?.attempts[p]&&<strong className="readout">{describe(round.attempts[p],memory)}</strong>}
        </div>)}
      </div>
      <div className="actions">
        {!ready && <button className="ghost" disabled={device.busy} onClick={device.toggle}>{device.label}</button>}
        {!busy && <button className="primary" disabled={!ready} onClick={()=>
          switchTurn ? begin(number,1) : round?.phase==="done"&&!finished ? begin(number+1) : startMatch()
        }><Play/>{switchTurn?"Start Player 2 turn":finished?"Play again":round?.phase==="done"?"Next round":"Start match"}</button>}
        {busy && <button className="ghost" onClick={cancel}>Cancel match</button>}
      </div>
    </div>
  );
}
