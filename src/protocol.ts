export const DEVICE = "reaction-arena", VERSION = 2;
export type Command = "hello"|"status"|"led"|"all"|"start"|"stop"|"sequence"|"ir"|"ping"|"reset"|"game_start"|"game_stop";
type Params = {index?:number;on?:boolean;enabled?:boolean;high?:boolean;protocol?:number;roundId?:number;mode?:string;level?:number;round?:number;polarities?:boolean[]};
export function frame(cmd:Command,id:number,params:Params={}) {
  return JSON.stringify({cmd,id,...params})+"\n";
}
export class Lines {
  private text=""; private dropping=false; private decoder=new TextDecoder();
  push(chunk:Uint8Array, line:(s:string)=>void, invalid:()=>void){
    for(const ch of this.decoder.decode(chunk,{stream:true})){
      if(ch==="\n"){
        if(this.dropping)invalid();else if(this.text.trim())line(this.text.trim());
        this.text="";this.dropping=false;
      }else if(!this.dropping){
        if(this.text.length>=2048){this.text="";this.dropping=true}else this.text+=ch;
      }
    }
  }
}
type Data = Record<string,unknown>;
type Snapshot={type:"status";id:number;running:boolean;buttons:boolean[];leds:boolean[];enabled:boolean[];high:boolean[];raw:number[]};
type InputEvent = {type:"pressed"|"released"|"ir";index:number;us:number;raw?:number;roundId?:number};
type DistanceEvent = {type:"distance";quality:"valid"|"no_echo"|"out_of_range";cm?:number;us:number;roundId?:number};
type PhaseEvent = {type:"game_phase";roundId:number;us:number;phase:"clear"|"wait"|"show"|"go"|"timeout";color:number;held?:number;sequence?:number[]};
export type GameEvent = PhaseEvent | ((InputEvent | DistanceEvent) & {roundId:number}) | {type:"game_error";roundId:number;message:string};
export type Event = Snapshot | {type:"ready";id:number;device:string;protocol:number;firmware:string} |
 InputEvent | DistanceEvent | PhaseEvent |
 {type:"pong"|"ack";id:number} | {type:"error";id:number;message:string};
const uint=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const bit=(v:unknown)=>v===0||v===1;
const bool=(v:unknown)=>typeof v==="boolean";
const array=(v:unknown,n:number,test:(v:unknown)=>boolean)=>Array.isArray(v)&&v.length===n&&v.every(test);
const color=(v:unknown)=>uint(v)&&v<3;
const roundId=(v:unknown)=>uint(v)&&v>0&&v<=0xffffffff;
export function parse(line:string):Event {
 const d:Data=JSON.parse(line);
 if(!d||typeof d!=="object"||Array.isArray(d))throw Error("Expected a JSON object");
 let valid=false;
 switch(d.type){
 case "ready":valid=uint(d.id)&&typeof d.device==="string"&&uint(d.protocol)&&typeof d.firmware==="string"&&d.firmware.length>0;break;
 case "status":valid=uint(d.id)&&bool(d.running)&&array(d.buttons,6,bool)&&array(d.leds,3,bool)&&array(d.enabled,2,bool)&&array(d.high,2,bool)&&array(d.raw,2,bit);break;
 case "pressed":case "released":valid=uint(d.us)&&uint(d.index)&&d.index<6;break;
 case "ir":valid=uint(d.us)&&uint(d.index)&&d.index<2&&bit(d.raw);break;
 case "distance":valid=uint(d.us)&&(d.quality==="valid"?typeof d.cm==="number"&&d.cm>=2&&d.cm<=400:(d.quality==="no_echo"||d.quality==="out_of_range")&&d.cm===undefined);break;
 case "ack":case "pong":valid=uint(d.id);break;
 case "error":valid=uint(d.id)&&typeof d.message==="string";break;
 case "game_phase":
   valid=roundId(d.roundId)&&uint(d.us)&&(d.color===-1||color(d.color))&&
     ["clear","wait","show","go","timeout"].includes(String(d.phase))&&typeof d.phase==="string"&&
     (d.phase==="wait"?uint(d.held)&&d.held<64:
       d.phase==="clear"?d.held===undefined||uint(d.held)&&d.held<4:d.held===undefined)&&
     (d.sequence===undefined||(d.phase==="go"&&Array.isArray(d.sequence)&&d.sequence.length>0&&d.sequence.length<=8&&d.sequence.every(color)));
   break;
 }
 if ("roundId" in d && !roundId(d.roundId)) valid=false;
 if(!valid)throw Error("Unrecognized or invalid firmware frame");
 return d as Event;
}
export function emptyBoard(){
 return {synced:false,running:false,buttons:Array.from({length:6},()=>({down:false,count:0,us:null as number|null,cycled:false})),leds:[false,false,false],
 ir:Array.from({length:2},()=>({enabled:false,high:false,raw:0,count:0})),distance:{quality:"unmeasured",cm:null as number|null,seen:false}};
}
export type Board=ReturnType<typeof emptyBoard>;
export function applyEvent(b:Board,e:Event):Board{
 if(e.type==="status")return {...b,synced:true,running:e.running,leds:e.leds,buttons:b.buttons.map((x,i)=>({...x,down:e.buttons[i]})),ir:b.ir.map((x,i)=>({...x,enabled:e.enabled[i],high:e.high[i],raw:e.raw[i],count:x.enabled===e.enabled[i]&&x.high===e.high[i]?x.count:0})),distance:e.running?b.distance:{...b.distance,quality:"unmeasured",cm:null}};
 if(!b.running)return b;
 if(e.type==="pressed"||e.type==="released")return {...b,buttons:b.buttons.map((x,i)=>i!==e.index?x:{down:e.type==="pressed",count:x.count+Number(e.type==="pressed"&&!x.down),us:e.us,cycled:x.cycled||(e.type==="released"&&x.down&&x.count>0)})};
 if(e.type==="ir")return {...b,ir:b.ir.map((x,i)=>i!==e.index||!x.enabled?x:{...x,raw:e.raw!,count:x.count+Number(x.raw!==e.raw&&Boolean(e.raw)===x.high)})};
 if(e.type==="distance")return {...b,distance:{quality:e.quality,cm:e.cm??null,seen:b.distance.seen||e.quality==="valid"}};
 return b;
}
export interface Port {open(o:{baudRate:number}):Promise<void>;close():Promise<void>;readable:ReadableStream<Uint8Array>|null;writable:WritableStream<Uint8Array>|null}
export type Link="Disconnected"|"Connecting"|"Serial port opened"|"Waiting for ESP32 handshake"|"ESP32 verified"|"Communication error";
type Entry={dir:"TX"|"RX"|"SYS";time:string;text:string};
const initial=()=>({state:"Disconnected" as Link,error:"",firmware:"",board:emptyBoard(),log:[] as Entry[],rx:0,tx:0});
export class Session{
 private data=initial();private listeners=new Set<()=>void>();
 private gameListeners=new Set<(event:GameEvent)=>void>();
 get=()=>this.data;
 subscribe=(f:()=>void)=>{this.listeners.add(f);return ()=>{this.listeners.delete(f)}};
 subscribeGame=(f:(event:GameEvent)=>void)=>{this.gameListeners.add(f);return ()=>{this.gameListeners.delete(f)}};
 private update(v:Partial<ReturnType<typeof initial>>){this.data={...this.data,...v};this.listeners.forEach(f=>f())}
 private note(dir:Entry["dir"],text:string){this.update({log:[...this.data.log.slice(-199),{dir,time:new Date().toLocaleTimeString("en-GB"),text}],rx:this.data.rx+Number(dir==="RX"),tx:this.data.tx+Number(dir==="TX")})}
 clear=()=>this.update({log:[]});clearError=()=>this.update({error:""});
 private reader?:ReadableStreamDefaultReader<Uint8Array>;private writer?:WritableStreamDefaultWriter<Uint8Array>;private port?:Port;
 private epoch=0;private timer?:ReturnType<typeof setInterval>;private next=1;private hello=0;private since=0;private retry=0;
 private pending=new Map<number,{want:string;sent:number;cmd:Command;roundId?:number}>();
 private closing?:Promise<void>;
 constructor(private clock=()=>Date.now(),private interval=250){}
 async connect(select:()=>Promise<Port>){
   if(this.closing)await this.closing;
   if(!["Disconnected","Communication error"].includes(this.data.state))return;
   const epoch=++this.epoch;this.update({...initial(),state:"Connecting"});
   try{
     const p=await select();if(epoch!==this.epoch)return;
     await p.open({baudRate:115200});
     if(epoch!==this.epoch){await p.close();return}
     this.port=p;this.update({state:"Serial port opened"});this.note("SYS","Serial port opened · 115200 baud");
     if(!p.readable||!p.writable)throw Error("Port has no serial streams");
     this.reader=p.readable.getReader();this.writer=p.writable.getWriter();
     this.update({state:"Waiting for ESP32 handshake"});this.hello=this.next++;this.since=this.clock();this.retry=this.since;
     void this.receive(epoch,this.reader);this.write("hello",this.hello,{protocol:VERSION});
     this.timer=setInterval(()=>this.tick(),this.interval);
   }catch(e){
     if(epoch!==this.epoch)return;
     if(!this.port&&(e as Error).name==="NotFoundError"){await this.close();return}
     await this.close((e as Error).message||"Serial connection failed");
   }
 }
 private write(cmd:Command,id:number,params:Params={}){
   if(!this.writer)return;
   const epoch=this.epoch,line=frame(cmd,id,params);this.note("TX",line.trim());
   return this.writer.write(new TextEncoder().encode(line)).catch(()=>{if(epoch===this.epoch)void this.close("Serial write failed")});
 }
 send=(cmd:Exclude<Command,"hello">,params:Params={})=>{
   if(this.closing||this.data.state!=="ESP32 verified")return;
   if(this.pending.size>=24){this.update({error:"Waiting for device acknowledgements"});return}
   const id=this.next++;this.pending.set(id,{cmd,want:cmd==="status"?"status":cmd==="ping"?"pong":"ack",sent:this.clock(),roundId:cmd==="game_start"?params.roundId:undefined});return this.write(cmd,id,params);
 };
 private tick(){
   const now=this.clock();
   if(this.data.state==="Waiting for ESP32 handshake"){
     if(now-this.since>=10000){void this.close("Handshake timed out. Check firmware, port and baud rate.");return}
     if(now-this.retry>=1000){this.retry=now;this.write("hello",this.hello,{protocol:VERSION})}
   }else if(this.data.state==="ESP32 verified"){
     if([...this.pending.values()].some(p=>now-p.sent>=3500)){void this.close("Device response timed out");return}
     if(now-this.retry>=1500){this.retry=now;this.send("ping")}
   }
 }
 private async receive(epoch:number,reader:ReadableStreamDefaultReader<Uint8Array>){
  const lines=new Lines();
  try{while(epoch===this.epoch){const {value,done}=await reader.read();if(epoch!==this.epoch)return;if(done)break;
   lines.push(value,s=>{if(epoch===this.epoch)this.accept(s)},()=>this.note("SYS","Discarded oversized frame"));
  }}catch{}if(epoch===this.epoch)void this.close("Device disconnected unexpectedly");
 }
 private accept(line:string){
   this.note("RX",line);
   let e:Event;try{e=parse(line)}catch{this.note("SYS","Ignored malformed or unsupported frame");return}
   if(this.data.state==="Waiting for ESP32 handshake"){
     if(e.type==="ready"&&e.id===this.hello){
       if(e.device!==DEVICE||e.protocol!==VERSION){void this.close("Incompatible firmware identity or protocol");return}
       this.update({state:"ESP32 verified",firmware:e.firmware});this.retry=this.clock();this.send("status");
     }else if(e.type==="error"&&e.id===this.hello)void this.close(e.message);
     return;
   }
   if(this.data.state!=="ESP32 verified")return;
   if(e.type==="ready"&&e.id===0){void this.close("ESP32 restarted. Reconnect to verify its new session.");return}
   if ("roundId" in e && e.roundId !== undefined) {
     this.gameListeners.forEach(f=>f(e as GameEvent));
     return;
   }
   if("id" in e&&e.id>0){
     const req=this.pending.get(e.id);if(!req||(e.type!==req.want&&e.type!=="error"))return;
     this.pending.delete(e.id);
     if(e.type==="error"&&req.roundId!==undefined)
       this.gameListeners.forEach(f=>f({type:"game_error",roundId:req.roundId!,message:e.message}));
     if(e.type==="ack"&&req.cmd==="reset")this.update({board:emptyBoard()});
   }
   if(e.type==="error"){this.update({error:e.message});return}
   this.update({board:applyEvent(this.data.board,e)});
 }
 async disconnect(){
  if(this.data.state==="ESP32 verified"){
    const stopped = this.send("stop");
    // Wait briefly for queued bytes to reach the board. Its independent
    // six-second lease also clears outputs after cable loss or a blocked write.
    await Promise.race([stopped,new Promise(resolve=>setTimeout(resolve,200))]);
  }
  await this.close();
 }
 close=(reason=""):Promise<void>=>{
  if(this.closing)return this.closing;
  ++this.epoch;clearInterval(this.timer);this.pending.clear();
  const reader=this.reader,writer=this.writer,port=this.port;
  this.reader=undefined;this.writer=undefined;this.port=undefined;
  this.update({state:reason?"Communication error":"Disconnected",error:reason,board:emptyBoard(),firmware:""});
  this.note("SYS",reason||"Disconnected");
  this.closing=(async()=>{
   try{await reader?.cancel()}catch{}finally{reader?.releaseLock()}
   try{await writer?.abort()}catch{}finally{writer?.releaseLock()}
   try{await port?.close()}catch{}
  })().finally(()=>{this.closing=undefined});
  return this.closing;
 };
}
