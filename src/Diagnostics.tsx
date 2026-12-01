import { useEffect, useRef, useState } from "react";
import {Activity, Cable, Cpu, Lightbulb, Radio, ScanLine, Terminal, ListChecks} from "lucide-react";
import type {Device} from "./serial";
import {applyEvent,emptyBoard,type Event} from "./protocol";
import {GPIO} from "./gpio";
import {colors,inks,type Settings} from "./model";
import "./diagnostics.css";

function Monitor({d}:{d:Device}){
 const [follow,setFollow]=useState(true),pane=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(follow&&pane.current)pane.current.scrollTop=pane.current.scrollHeight},[d.log,follow]);
 return <section className="surface monitor"><div className="flexline"><h2><Terminal/> Serial monitor</h2><div className="tools"><label><input type="checkbox" checked={follow} onChange={e=>setFollow(e.target.checked)}/> Auto-scroll</label><button onClick={d.clear}>Clear logs</button></div></div>
 <div className="traffic"><span className={d.log.at(-1)?.dir==="TX"?"flash":""}>TX {d.tx}</span><span className={d.log.at(-1)?.dir==="RX"?"flash":""}>RX {d.rx}</span><span>Physical serial · last 200 entries</span></div>
 <div className="log" ref={pane} tabIndex={0} aria-label="Raw serial frames">{d.log.length?d.log.map((l,i)=><div key={i}><time>{l.time}</time> <b>{l.dir}</b> {l.text}</div>):"Waiting for serial traffic."}</div></section>
}
export default function Diagnostics({s,d,changeMode}:{s:Settings;d:Device;changeMode:()=>void}){
 const sim=s.simulation;
 const [demo,setDemo]=useState(emptyBoard),[observed,setObserved]=useState<boolean[]>([false,false,false,false]);
 const [seq,setSeq]=useState(-1);
 const b=sim?demo:d.board;
 const ready=sim||(d.connected&&b.synced);
 const active=ready&&b.running;
 const now=()=>Math.round(performance.now()*1000);
 const apply=(e:Event)=>setDemo(prev=>applyEvent(prev,e));
 useEffect(()=>()=>{if(!sim&&d.connected)d.send("stop")},[sim,d.connected,d.send]);
 useEffect(()=>{if(seq<0)return;const id=setTimeout(()=>{const next=seq+1;setDemo(prev=>({...prev,leds:prev.leds.map((_,i)=>i===next)}));setSeq(next<4?next:-1)},600);return ()=>clearTimeout(id)},[seq]);
 function run(on:boolean){
   if(sim){setSeq(-1);setDemo(prev=>({...prev,running:on,synced:true,leds:prev.leds.map(()=>false),distance:{...prev.distance,quality:"unmeasured",cm:null}}))}
   else d.send(on?"start":"stop");
 }
 function leds(i:number|"all"|"sequence",on=true){
   if(!active)return;
   if(!sim){if(i==="all")d.send("all",{on});else if(i==="sequence")d.send("sequence");else d.send("led",{index:i,on});return}
   setSeq(i==="sequence"?0:-1);setDemo(prev=>({...prev,leds:prev.leds.map((old,n)=>i==="all"?on:i==="sequence"?n===0:n===i?on:old)}))
 }
 function configure(i:number,enabled:boolean,high:boolean){
  if(!sim)d.send("ir",{index:i,enabled,high});
  else setDemo(prev=>({...prev,ir:prev.ir.map((x,n)=>n===i?{...x,enabled,high,count:0,raw:Number(!high)}:x)}));
 }
 const steps=[
  ["Open serial port",sim?"Simulated port":d.connected||d.state==="Waiting for ESP32 handshake"?"Open":"Pending"],
  ["Verify firmware handshake",sim?"Simulation":d.connected?'Verified · '+d.firmware:"Pending"],
  ...[0,1].map(i=>["Test Player "+(i+1)+" buttons",b.buttons.slice(i*4,i*4+4).filter(x=>x.cycled).length+" / 4 cycled"]),
  ["Observe LED outputs",observed.filter(Boolean).length+" / 4 observed"],
  ["Trigger IR sensors",b.ir.filter(x=>x.count>0).length+" / 2 detected"],
  ["Measure a target",b.distance.seen?"Valid echo received":"Pending"]
 ];
 return <div className="bench"><section className="bench-bar surface"><div><small>{sim?"BROWSER SIMULATION":"PHYSICAL DEVICE"}</small><h2><Cpu/>{sim?"Simulated test bench":d.state}</h2><p>{sim?"Local controls generate sample transitions.":d.connected?"Firmware "+d.firmware+" · Protocol 1 · 115200 baud":"Connect the board and verify its firmware to enable tests."}</p></div>
 <div className="tools"><button onClick={changeMode}>{sim?"Use hardware":"Use simulation"}</button>{!sim&&<button onClick={d.toggle} disabled={d.busy}><Cable size={14}/>{d.label}</button>}<button className="primary" disabled={!ready} onClick={()=>run(!b.running)}>{b.running?"Stop diagnostics":"Start diagnostics"}</button></div></section>
 <div className="station-grid"><section className="surface"><h2><Activity/> Push buttons</h2>{([GPIO.player1,GPIO.player2]).map((bank,p)=><div key={p}><h3 className="subsection">{s.names[p]}</h3><div className="bench-inputs">{Object.values(bank).map((pin,i)=>{const n=p*4+i,x=b.buttons[n];return <div className={'channel '+(active&&x.down?'lit':'')} key={pin}><b style={{color:inks[i]}}>{colors[i]}</b><small>GPIO {pin}</small><span>{active?(x.down?"Pressed":"Released"):"Idle"}</span><small>{x.count} presses · {x.cycled?"Cycled":"Untested"}</small><small>{x.us===null?"No event":x.us+" µs"}</small>{sim&&<button disabled={!active} onClick={()=>apply({type:x.down?"released":"pressed",index:n,us:now()})}>{x.down?"Release":"Press"}</button>}</div>})}</div></div>)}</section>
 <section className="surface"><h2><Lightbulb/> Shared LEDs</h2><p>Toggle each output and confirm the matching lamp lights.</p><div className="bench-inputs">{Object.values(GPIO.leds).map((pin,i)=><div className="channel" key={pin}><b style={{color:inks[i]}}>{colors[i]}</b><small>GPIO {pin}</small><button disabled={!active} aria-label={'Toggle '+colors[i]+' LED'} aria-pressed={b.leds[i]} onClick={()=>leds(i,!b.leds[i])}>{ready?(b.leds[i]?"ON":"OFF"):"—"}</button><label><input type="checkbox" checked={observed[i]} disabled={!active||(!observed[i]&&!b.leds[i])} onChange={e=>setObserved(v=>v.map((x,n)=>n===i?e.target.checked:x))}/> Seen</label></div>)}</div><div className="tools"><button disabled={!active} onClick={()=>leds("all")}>All on</button><button disabled={!active} onClick={()=>leds("all",false)}>All off</button><button disabled={!active} onClick={()=>leds("sequence")}>Run sequence</button></div></section>
 <section className="surface"><h2><Radio/> Infrared receivers</h2><p>Enable only wired, voltage-checked receivers. Trigger each sensor after enabling it.</p>{b.ir.map((x,i)=><div key={i} className="ir-row"><b>P{i+1} · GPIO {Object.values(GPIO.ir)[i]}</b><div className="tools"><label><input type="checkbox" checked={x.enabled} disabled={!active} onChange={e=>configure(i,e.target.checked,x.high)}/> Enable</label><select disabled={!active} aria-label={'Player '+(i+1)+' IR polarity'} value={x.high?"HIGH":"LOW"} onChange={e=>configure(i,x.enabled,e.target.value==="HIGH")}><option value="LOW">Active LOW</option><option value="HIGH">Active HIGH</option></select></div><small>{active&&x.enabled?(Boolean(x.raw)===x.high?"Detected":"Clear")+" · raw "+x.raw:"No active input"} · {x.count} detections</small>{sim&&<button disabled={!active||!x.enabled} onClick={()=>apply({type:"ir",index:i,us:now(),raw:1-x.raw})}>Change signal</button>}</div>)}</section>
 <section className="surface"><h2><ScanLine/> Ultrasonic range</h2><strong className="reading">{active&&b.distance.cm!==null?b.distance.cm.toFixed(1):"—"} <small>cm</small></strong><div className="distance"><i style={{width:(active?(b.distance.cm??0)/4:0)+"%"}}/></div><p>{!active?"Diagnostics stopped":({valid:"Valid echo",no_echo:"No echo received",out_of_range:"Outside 2–400 cm range",unmeasured:"Awaiting measurement"}[b.distance.quality])}</p>{sim&&<><label className="field">Simulated distance<input type="range" disabled={!active} min="2" max="400" value={b.distance.cm??2} onChange={e=>apply({type:"distance",us:now(),quality:"valid",cm:+e.target.value})}/></label><div className="tools"><button disabled={!active} onClick={()=>apply({type:"distance",us:now(),quality:"no_echo"})}>No echo</button><button disabled={!active} onClick={()=>apply({type:"distance",us:now(),quality:"out_of_range"})}>Out of range</button></div></>}</section></div>
 <section className="surface"><h2><ListChecks/> {sim?"Simulation walkthrough":"Hardware verification"}</h2><ol className="guided">{steps.map(([name,state],i)=><li key={name}><span>{i+1}. {name}</span><strong>{state}</strong></li>)}</ol><div className="tools">{!sim&&<><button disabled={!d.connected} onClick={()=>d.send("status")}>Refresh status</button><button disabled={!d.connected} onClick={()=>d.send("ping")}>Ping</button></>}<button disabled={!ready} onClick={()=>{if(sim){setSeq(-1);setDemo(emptyBoard())}else d.send("reset");setObserved([false,false,false,false])}}>Reset test bench</button></div></section><Monitor d={d}/></div>;
}
