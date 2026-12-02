import type { Mode } from "./model";
import type { GameEvent } from "./protocol";

export type Attempt = {
  status: "complete" | "false start" | "incorrect" | "timeout";
  correct: number;
  total: number;
  us?: number;
  errorTenths?: number;
  spreadTenths?: number;
};

type Reading = { us: number; cm: number | null };
type Round = {
  id: number;
  mode: Mode["id"];
  phase: "arming" | "clear" | "wait" | "show" | "go" | "done" | "error";
  color: number;
  started: number | null;
  sequence: number[];
  attempts: [Attempt | null, Attempt | null];
  progress: [number, number];
  inputs: boolean[];
  polarities: boolean[];
  readings: Reading[];
  turn: number;
  target: number;
  level: number;
  message: string;
};

export function newRound(
  id: number,
  mode: Mode["id"],
  level: number,
  number: number,
  turn = 0,
  target = 25,
  polarities = [false, false],
  prior: Attempt | null = null,
): Round {
  return {
    id, mode, turn, target, level, polarities,
    phase: "arming", color: -1, started: null,
    sequence: Array(mode === "memory" ? Math.min(8, 2 + level + number) : 1).fill(-1),
    attempts: [prior, null], progress: [0, 0],
    inputs: Array(mode === "quick" ? 2 : 6).fill(false),
    readings: [], message: "",
  };
}

function result(round: Round, player: number, attempt: Attempt): Round {
  const attempts = [...round.attempts] as Round["attempts"];
  attempts[player] = attempt;
  const done = round.mode === "precision" || attempts.every(Boolean);
  return { ...round, attempts, phase: done ? "done" : round.phase, color: done ? -1 : round.color, message: "" };
}

function miss(round: Round, player: number, status: Attempt["status"]): Round {
  return result(round, player, {
    status, correct: round.progress[player], total: round.sequence.length,
  });
}

export function stability(round: Round, at: number) {
  const recent = round.readings.filter(r => r.us <= at && at - r.us <= 650_000).slice(-3);
  if (recent.length !== 3 || recent.some(r => r.cm === null) ||
      recent[2].us - recent[0].us < 350_000 || at - recent[2].us > 350_000) return null;
  const values = recent.map(r => Math.round(r.cm! * 10)).sort((a,b) => a-b);
  const spread = values[2] - values[0];
  if (spread > [35, 25, 15][round.level]) return null;
  return { spread, cm: values[1] / 10, error: Math.abs(values[1] - round.target * 10) };
}

export function processHardware(round: Round, event: GameEvent): Round {
  if (event.roundId !== round.id || round.phase === "done" || round.phase === "error") return round;
  if (event.type === "game_error") return { ...round, phase: "error", message: event.message };
  if (event.type === "game_phase") {
    if (event.phase === "timeout") {
      if (round.mode === "precision") return miss(round, round.turn, "timeout");
      return [0,1].reduce((r,p) => r.attempts[p] ? r : miss(r,p,"timeout"), round);
    }
    let next: Round = {
      ...round, phase: event.phase, color: event.color,
      started: event.phase === "go" ? event.us : round.started,
      sequence: event.sequence ?? round.sequence,
    };
    if (event.held !== undefined) {
      const held = event.held;
      next = { ...next, inputs: round.inputs.map((_,i) => Boolean(held & (1 << i))) };
      if (round.mode === "reflex" || round.mode === "memory")
        for (let p=0;p<2;p++) if (held & (7 << (p*3))) next=miss(next,p,"false start");
    }
    return next;
  }
  if (event.type === "distance") {
    if (round.mode !== "precision" || round.started === null || event.us < round.started) return round;
    return { ...round, readings:[...round.readings.slice(-7),{us:event.us,cm:event.cm??null}] };
  }
  const infrared = event.type === "ir";
  if (infrared !== (round.mode === "quick")) return round;
  const down = infrared ? Boolean(event.raw) === round.polarities[event.index] : event.type === "pressed";
  const next: Round = { ...round, inputs:round.inputs.map((v,i) => i===event.index ? down : v) };
  if (!down || round.phase === "arming" || round.phase === "clear") return next;
  const player = infrared ? event.index : Math.floor(event.index/3);
  if (round.attempts[player]) return next;
  const us = round.started === null ? -1 : event.us - round.started;
  if (us < 0) return round.mode === "precision" ? next : miss(next,player,"false start");
  const windowUs = round.mode === "reflex" || round.mode === "quick" ? 5_000_000 : 12_000_000;
  if (us >= windowUs) return next;
  if (round.mode === "precision") {
    if (player !== round.turn) return next;
    const stable = stability(round,event.us);
    if (!stable) return { ...next, message: "Hold your hand steady, then release and press to lock." };
    return result(next,player,{status:"complete",correct:1,total:1,us,errorTenths:stable.error,spreadTenths:stable.spread});
  }
  const progress = round.progress[player];
  const expected = round.mode === "memory" ? round.sequence[progress] : round.color;
  if (!infrared && event.index%3 !== expected) return miss(next,player,"incorrect");
  const correct = progress+1;
  if (correct < round.sequence.length) {
    const steps = [...round.progress] as Round["progress"];
    steps[player] = correct;
    return { ...next, progress:steps };
  }
  return result(next,player,{status:"complete",correct,total:round.sequence.length,us});
}

export function roundWinner(mode: Mode["id"], [left,right]: Round["attempts"]) {
  if (!left || !right) return -1;
  if (mode === "memory" && left.correct !== right.correct) return left.correct > right.correct ? 0 : 1;
  if (left.status !== "complete" || right.status !== "complete") {
    return left.status === right.status ? -1 : left.status === "complete" ? 0 : right.status === "complete" ? 1 : -1;
  }
  if (left.errorTenths !== right.errorTenths) return left.errorTenths! < right.errorTenths! ? 0 : 1;
  if (left.spreadTenths !== right.spreadTenths) return left.spreadTenths! < right.spreadTenths! ? 0 : 1;
  const delta = left.us! - right.us!;
  return Math.abs(delta) <= 1_000 ? -1 : delta < 0 ? 0 : 1;
}

export const milliseconds = (us:number) => Math.round(us/100)/10;
