import {afterEach,expect,it,vi} from "vitest";
import {readFileSync} from "node:fs";
import {GPIO} from "../src/gpio";
import {Session,Lines,parse,applyEvent,emptyBoard,type Event} from "../src/protocol";
const bytes=(s:string)=>new TextEncoder().encode(s);
const snapshot={type:"status",id:0,running:true,buttons:Array(6).fill(false),leds:Array(3).fill(false),enabled:[true,false],high:[false,false],raw:[1,0]} as const;
const ready=(id:number)=>({type:"ready",device:"reaction-arena",firmware:"1.0.0",protocol:2,id});
afterEach(()=>vi.useRealTimers());
function mockPort(onWrite?: (line:string)=>Promise<void>|undefined){
 let wire!:ReadableStreamDefaultController<Uint8Array>;const writes:string[]=[];
 const p={open:vi.fn(),close:vi.fn(),readable:new ReadableStream<Uint8Array>({start(c){wire=c}}),writable:new WritableStream<Uint8Array>({write(chunk){const line=new TextDecoder().decode(chunk);writes.push(line);return onWrite?.(line)}})};
 return {p,writes,rx:(v:object)=>wire.enqueue(bytes(JSON.stringify(v)+"\n")),raw:(s:string)=>wire.enqueue(bytes(s)),drop:()=>wire.close()};
}
const flush=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve()};
it("decodes split UTF-8, partial lines, CRLF and multiple frames",()=>{
 const lines=new Lines(),got:string[]=[];const data=bytes('{"message":"µs"}\r\n{}\n');
 for(const byte of data)lines.push(Uint8Array.of(byte),s=>got.push(s),()=>{throw Error()});
 expect(got).toEqual(['{"message":"µs"}','{}']);
});
it("discards one oversized line and resynchronizes",()=>{const got=vi.fn(),bad=vi.fn();new Lines().push(bytes('x'.repeat(10000)+'\n{}\n'),got,bad);expect(bad).toHaveBeenCalledOnce();expect(got).toHaveBeenCalledExactlyOnceWith('{}')});
it.each(['{','null','[]','{"type":"ir","index":2,"raw":1,"us":0}','{"type":"distance","quality":"valid","cm":401,"us":2}','{"type":"status","id":0}','{"type":"pressed","index":-1,"us":0}'])("rejects invalid frame %s",s=>expect(()=>parse(s)).toThrow());
it("maps press/release cycles, IR edges and current distance without inventing measurements",()=>{
 let b=applyEvent(emptyBoard(),parse(JSON.stringify(snapshot)));
 for(const e of [{type:"pressed",index:2,us:4294967300},{type:"released",index:2,us:4294999999},{type:"ir",index:0,us:5,raw:0},{type:"distance",us:6,quality:"valid",cm:44.7},{type:"distance",us:7,quality:"no_echo"}])b=applyEvent(b,parse(JSON.stringify(e)));
 expect(b.buttons[2]).toEqual({count:1,us:4294999999,down:false,cycled:true});expect(b.ir[0].count).toBe(1);expect(b.distance).toEqual({quality:"no_echo",seen:true,cm:null});
});
it("requires a correlated handshake, ignores malformed data, sends LED commands and applies device readback",async()=>{
 const m=mockPort(),s=new Session();const states:string[]=[];s.subscribe(()=>states.push(s.get().state));
 await s.connect(async()=>m.p);const id=JSON.parse(m.writes[0]).id;
 m.rx(ready(0));m.rx(ready(id+10));m.raw("bad\n");m.rx(snapshot);await flush();
 s.send("led",{index:1,on:true});expect(m.writes.length).toBe(1);expect(s.get().board.synced).toBe(false);
 m.rx(ready(id));await flush();expect(s.get().state).toBe("ESP32 verified");expect(states).toContain("Serial port opened");
 m.rx({...snapshot,id:JSON.parse(m.writes.at(-1)!).id});await flush();s.send("led",{index:1,on:true});await flush();
 const led=JSON.parse(m.writes.at(-1)!);expect(led).toMatchObject({cmd:"led",index:1,on:true});expect(m.writes.at(-1)).toMatch(/\n$/);
 expect(s.get().board.leds[1]).toBe(false);
 m.rx({type:"ack",id:led.id});m.rx({...snapshot,leds:[false,true,false]});await flush();expect(s.get().board.leds[1]).toBe(true);
 await s.disconnect();expect(m.p.close).toHaveBeenCalledOnce();expect(m.p.readable.locked||m.p.writable.locked).toBe(false);expect(s.get().board.synced).toBe(false);
});
it("handles cancelled selection without a communication error",async()=>{const s=new Session();await s.connect(async()=>{throw new DOMException("cancelled","NotFoundError")});expect(s.get().state).toBe("Disconnected");expect(s.get().error).toBe("")});
it("routes round events to gameplay without changing the diagnostic input counters",async()=>{
 const m=mockPort(),s=new Session(),receive=vi.fn();
 s.subscribeGame(receive);
 await s.connect(async()=>m.p);
 m.rx(ready(JSON.parse(m.writes[0]).id));
 await flush();
 m.rx(snapshot);
 s.send("game_start",{roundId:42,mode:"reflex",round:1,level:0});
 await flush();
 const start=JSON.parse(m.writes.at(-1)!);
 expect(start).toMatchObject({cmd:"game_start",roundId:42});
 m.rx({type:"ack",id:start.id});
 m.rx({type:"game_phase",roundId:42,phase:"go",color:2,us:555});
 const press={type:"pressed",roundId:42,index:2,us:120555};
 m.rx(press);await flush();
 expect(receive).toHaveBeenCalledTimes(2);
 expect(receive).toHaveBeenLastCalledWith(press);
 expect(s.get().board.buttons[2].count).toBe(0);
 await s.close();
});
it("keeps the serial link open until the stop write completes",async()=>{
 vi.useFakeTimers();
 let finishWrite!:()=>void;
 const stopWrite=new Promise<void>(resolve=>{finishWrite=resolve});
 const m=mockPort(line=>JSON.parse(line).cmd==="stop"?stopWrite:undefined),s=new Session();
 await s.connect(async()=>m.p);
 m.rx(ready(JSON.parse(m.writes[0]).id));
 await vi.advanceTimersByTimeAsync(0);
 const disconnect=s.disconnect();
 await vi.advanceTimersByTimeAsync(0);
 expect(JSON.parse(m.writes.at(-1)!).cmd).toBe("stop");
 expect(s.get().state).toBe("ESP32 verified");
 finishWrite();
 await disconnect;
 expect(m.p.close).toHaveBeenCalledOnce();
});
it("recovers from cable loss and verifies a fresh port on reconnect",async()=>{const s=new Session(),m=mockPort();await s.connect(async()=>m.p);m.rx(ready(JSON.parse(m.writes[0]).id));await flush();m.drop();await flush();expect(s.get().state).toBe("Communication error");const next=mockPort();await s.connect(async()=>next.p);next.rx(ready(JSON.parse(next.writes[0]).id));await flush();expect(s.get().state).toBe("ESP32 verified");await s.close()});
it("retries across board reset, then times out and releases the port",async()=>{vi.useFakeTimers();const s=new Session(),m=mockPort();await s.connect(async()=>m.p);await vi.advanceTimersByTimeAsync(2200);expect(m.writes.length).toBeGreaterThan(1);await vi.advanceTimersByTimeAsync(8100);expect(s.get().error).toMatch(/Handshake timed out/);expect(m.p.close).toHaveBeenCalledOnce()});
it("times out an unacknowledged command on an open but unresponsive port",async()=>{vi.useFakeTimers();const s=new Session(),m=mockPort();await s.connect(async()=>m.p);m.rx(ready(JSON.parse(m.writes[0]).id));await flush();await vi.advanceTimersByTimeAsync(4000);expect(s.get().state).toBe("Communication error");expect(s.get().error).toContain("response timed out")});
it("rejects an incompatible protocol",async()=>{const s=new Session(),m=mockPort();await s.connect(async()=>m.p);m.rx({...ready(JSON.parse(m.writes[0]).id),protocol:1});await flush();expect(s.get().state).toBe("Communication error");await s.close()});
it("matches the frontend GPIO assignments to the downloadable sketch",()=>{
 const ino=readFileSync(new URL("../firmware/ReactionArena/ReactionArena.ino",import.meta.url),"utf8");
 for(const [name,pins] of Object.entries({BUTTONS:[...Object.values(GPIO.player1),...Object.values(GPIO.player2)],LEDS:Object.values(GPIO.leds),IR:Object.values(GPIO.ir)})){
 const nums=ino.match(new RegExp(name+"\\[\\] = \\{([^}]+)"))![1].split(",").map(Number);expect(nums).toEqual(pins)}
 expect(ino).toContain("TRIG = "+GPIO.ultrasonic.trig+", ECHO = "+GPIO.ultrasonic.echo);
});
