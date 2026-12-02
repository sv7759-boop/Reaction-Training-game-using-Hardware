import {useEffect,useState,useSyncExternalStore} from "react";
import {Session,type Port} from "./protocol";
export function useDevice(){
 const [session]=useState(()=>new Session());
 const data=useSyncExternalStore(session.subscribe,session.get);
 useEffect(()=>()=>{void session.close()},[session]);
 const toggle=async()=>{
   if(session.get().state==="ESP32 verified"){await session.disconnect();return}
   if(session.get().state==="Waiting for ESP32 handshake"){await session.close();return}
   await session.connect(()=>{
     const serial=(navigator as Navigator&{serial?:{requestPort():Promise<Port>}}).serial;
     if(!serial)throw Error("Web Serial requires desktop Chrome or Edge on localhost or HTTPS.");
     return serial.requestPort();
   });
 };
 return {...data,connected:data.state==="ESP32 verified",busy:data.state==="Connecting"||data.state==="Serial port opened",label:data.state==="ESP32 verified"?"Disconnect":data.state==="Waiting for ESP32 handshake"?"Cancel handshake":"Connect device",toggle,send:session.send,subscribeGame:session.subscribeGame,clear:session.clear,clearError:session.clearError};
}
export type Device=ReturnType<typeof useDevice>;
