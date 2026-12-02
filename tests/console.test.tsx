// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {beforeEach,afterEach,expect,it,vi} from "vitest";
import Game from "../src/Game";
import HardwareGame from "../src/HardwareGame";
import Diagnostics from "../src/Diagnostics";
import {defaults,modes} from "../src/model";
import {emptyBoard,type GameEvent} from "../src/protocol";
import type {Device} from "../src/serial";
let root:Root,host:HTMLDivElement;
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});host=document.createElement("div");document.body.append(host);root=createRoot(host)});
afterEach(()=>{act(()=>root.unmount());host.remove();vi.restoreAllMocks();vi.useRealTimers()});
function click(label:string){const button=[...host.querySelectorAll("button")].find(b=>b.textContent?.trim()===label);expect(button,label).toBeTruthy();act(()=>button!.click())}
it.each(modes.map(m=>[m.name,m] as const))("plays a complete simulated %s match",(_,mode)=>{
 vi.useFakeTimers();vi.spyOn(Math,"random").mockReturnValue(0);const finish=vi.fn();
 act(()=>root.render(<Game settings={{...defaults,sound:false,animation:false,rounds:1}} mode={mode} onFinish={finish} onExit={()=>{}}/>));
 click("Start match");act(()=>vi.advanceTimersByTime(7000));
 const hits=mode.id==="memory"?4:1;
 for(let i=0;i<hits;i++) for(const key of ['a','j'])act(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key})));
 expect(finish).toHaveBeenCalledOnce();expect(finish.mock.calls[0][0]).toMatchObject({mode:mode.name,simulated:true});expect(finish.mock.calls[0][0].times.every((a:number[])=>a.length===1)).toBe(true);
});
it("keeps simulated button and LED activity away from the physical link and clears demo values on switching",()=>{
 const send=vi.fn();const d={send,board:emptyBoard(),connected:false,state:"Disconnected",log:[],rx:0,tx:0,clear:vi.fn(),toggle:vi.fn(),label:"Connect device"} as unknown as Device;
 function show(simulation:boolean){act(()=>root.render(<Diagnostics key={String(simulation)} s={{...defaults,simulation}} d={d} changeMode={()=>show(!simulation)}/>))}
 show(true);click("Start diagnostics");click("Press");click("Release");click("All on");expect(host.textContent).toContain("1 presses");expect(send).not.toHaveBeenCalled();click("Use hardware");expect(host.textContent).not.toContain("1 presses");expect(host.querySelector<HTMLButtonElement>('[aria-label="Toggle Red LED"]')?.disabled).toBe(true);expect(host.textContent).toContain("PHYSICAL DEVICE");
});
it("renders a scored hardware match and turns off outputs after processing both players",()=>{
 const send=vi.fn(),onFinish=vi.fn();
 let deliver!:(event:GameEvent)=>void;
 const subscribeGame=(listener:typeof deliver)=>{deliver=listener;return ()=>{}};
 const device={send,subscribeGame,board:{...emptyBoard(),synced:true},connected:true,state:"ESP32 verified"} as unknown as Device;
 act(()=>root.render(<HardwareGame mode={modes[0]} settings={{...defaults,simulation:false,rounds:1}} device={device} onFinish={onFinish} onExit={()=>{}}/>));
 click("Start match");
 const roundId=send.mock.calls[0][1].roundId;
 act(()=>{
   deliver({type:"game_phase",phase:"go",roundId,us:1_000_000,color:1});
   deliver({type:"pressed",index:4,roundId,us:1_250_000});
   deliver({type:"pressed",index:1,roundId,us:1_240_000});
 });
 expect(onFinish).toHaveBeenCalledWith(expect.objectContaining({simulated:false,scores:[1,0],times:[[240],[250]]}));
 expect(host.textContent).toContain("Player 1 wins!");
 expect(send).toHaveBeenLastCalledWith("game_stop",{roundId});
});
