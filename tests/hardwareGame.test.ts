import { describe, expect, it } from "vitest";
import { newRound, processHardware, roundWinner, stability } from "../src/hardwareRound";
import type { GameEvent } from "../src/protocol";

const id = 21;
const phase = (name: "clear"|"wait"|"show"|"go"|"timeout", us: number, extra: {held?:number;sequence?:number[];color?:number} = {}): GameEvent =>
  ({ type:"game_phase", roundId:id, phase:name, us, color:-1, ...extra });
const press = (index:number,us:number): GameEvent => ({type:"pressed",roundId:id,index,us});
const ir = (index:number,raw:number,us:number): GameEvent => ({type:"ir",roundId:id,index,raw,us});
const echo = (cm:number|null,us:number): GameEvent => cm === null
  ? {type:"distance",roundId:id,quality:"no_echo",us}
  : {type:"distance",roundId:id,quality:"valid",cm,us};
const play = (s:ReturnType<typeof newRound>,...events:GameEvent[]) => events.reduce(processHardware,s);

describe("ESP32 gameplay",()=>{
  it("scores reflex by device time even when the faster player's frame arrives later",()=>{
    const r = play(newRound(id,"reflex",1,1),phase("wait",1,{held:0}),phase("go",1_000_000,{color:1}),
      press(1,1_245_000),press(4,1_240_000));
    expect(r.attempts.map(a=>a?.us)).toEqual([245_000,240_000]);
    expect(roundWinner("reflex",r.attempts)).toBe(1);
  });
  it("distinguishes false starts, wrong colors, stale rounds and held buttons",()=>{
    const r = play(newRound(id,"reflex",1,1),phase("wait",1,{held:1}),phase("go",1_000_000,{color:2}),
      {...press(5,1_100_000),roundId:id+1},press(4,1_200_000));
    expect(r.attempts.map(a=>a?.status)).toEqual(["false start","incorrect"]);
    expect(roundWinner("reflex",r.attempts)).toBe(-1);
  });
  it("uses the original debounced transition time for an early press received after the signal",()=>{
    const r = play(newRound(id,"reflex",0,1),phase("wait",1,{held:0}),phase("go",1_000_000,{color:0}),
      press(0,999_999),press(3,1_100_000));
    expect(r.attempts[0]?.status).toBe("false start");
    expect(roundWinner("reflex",r.attempts)).toBe(1);
  });
  it("scores a memory sequence and reports the other player's correct prefix",()=>{
    const r = play(newRound(id,"memory",0,1),phase("wait",1,{held:0}),
      phase("show",100,{color:2}),phase("go",1_000_000,{sequence:[2,0,1]}),
      press(2,1_100_000),press(5,1_120_000),press(3,1_300_000),press(0,1_350_000),
      press(5,1_400_000),press(1,1_500_000));
    expect(r.attempts.map(a=>[a?.correct,a?.total,a?.us])).toEqual([[3,3,500_000],[2,3,undefined]]);
    expect(roundWinner("memory",r.attempts)).toBe(0);
  });
  it("waits for clear beams, then detects premature movement and respects per-player polarity",()=>{
    const r = play(newRound(id,"quick",1,1,0,25,[false,true]),phase("clear",1),
      ir(0,0,10),ir(0,1,20),phase("wait",30,{held:0}),ir(0,0,40),ir(0,1,50),
      phase("go",1_000_000,{color:1}),ir(1,0,1_100_000),ir(1,1,1_200_000));
    expect(r.attempts.map(a=>[a?.status,a?.us])).toEqual([["false start",undefined],["complete",200_000]]);
  });
  it("ties near-simultaneous IR inputs and times out missing or late responders",()=>{
    const quick=newRound(id,"quick",1,1);
    const go=phase("go",1_000_000,{color:1});
    expect(roundWinner("quick",play(quick,go,ir(1,0,1_100_000),ir(0,0,1_100_600)).attempts)).toBe(-1);
    const r=play(quick,go,ir(0,0,6_000_001),phase("timeout",6_020_000));
    expect(r.attempts.map(a=>a?.status)).toEqual(["timeout","timeout"]);
  });
  it("rejects unstable or invalid precision locks, then ranks sequential turns by accuracy",()=>{
    const go=phase("go",1_000_000,{color:1});
    let r=play(newRound(id,"precision",2,1,0,25),go,
      echo(22,1_050_000),echo(null,1_250_000),echo(22.3,1_450_000),press(0,1_460_000));
    expect(r.attempts[0]).toBeNull();
    expect(r.message).toMatch(/steady/);
    r=play(r,echo(22.4,1_650_000),echo(22.2,1_850_000),press(3,1_860_000));
    expect(r.attempts[0]).toBeNull();
    r=play(r,press(0,1_870_000));
    expect(r.attempts[0]).toMatchObject({status:"complete",errorTenths:27});
    const next=play(newRound(id,"precision",2,1,1,25,[false,false],r.attempts[0]),go,
      echo(25.1,1_100_000),echo(25.4,1_300_000),echo(25.3,1_500_000),press(4,1_600_000));
    expect(next.attempts[1]).toMatchObject({status:"complete",errorTenths:3});
    expect(roundWinner("precision",next.attempts)).toBe(1);
  });
  it("filters out readings after the lock timestamp and rejects expired samples",()=>{
    const r=play(newRound(id,"precision",1,1),phase("go",1_000_000),
      echo(25,1_100_000),echo(25,1_300_000),echo(25,1_500_000));
    expect(stability(r,1_490_000)).toBeNull();
    expect(stability(r,2_000_000)).toBeNull();
    expect(stability(r,1_520_000)?.error).toBe(0);
  });
});
