import { useEffect, useRef, useState } from "react";
interface Port {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}
export type Entry = {
  time: string;
  dir: "RX" | "TX" | "SYS" | "SIM";
  text: string;
};
export function useDevice() {
  const serial = (
    navigator as Navigator & { serial?: { requestPort(): Promise<Port> } }
  ).serial;
  const [connected, setConnected] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [log, setLog] = useState<Entry[]>([]),
    [rx, setRx] = useState(0),
    [tx, setTx] = useState(0);
  const port = useRef<Port | null>(null),
    reader = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null),
    reading = useRef<Promise<void> | null>(null),
    closing = useRef(false),
    lock = useRef(false);
  function add(dir: Entry["dir"], text: string) {
    setLog((prev) => [
      ...prev.slice(-199),
      { dir, text, time: new Date().toLocaleTimeString("en-GB") },
    ]);
  }
  async function disconnect() {
    closing.current = true;
    try {
      await reader.current?.cancel();
      await reading.current;
      await port.current?.close();
    } catch (e) {
      setError(String(e));
    } finally {
      port.current = null;
      setConnected(false);
      closing.current = false;
      add("SYS", "Port closed");
    }
  }
  async function toggle() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (connected) {
        await disconnect();
        return;
      }
      if (!serial)
        throw Error(
          "Web Serial is unavailable. Open desktop Chrome or Edge on localhost or HTTPS.",
        );
      const p = await serial.requestPort();
      await p.open({ baudRate: 115200 });
      port.current = p;
      setConnected(true);
      add("SYS", "Port open at 115200 baud");
      reading.current = (async () => {
        const r = p.readable?.getReader();
        if (!r) return;
        reader.current = r;
        const decoder = new TextDecoder();
        try {
          while (true) {
            const result = await r.read();
            if (result.done) break;
            setRx((n) => n + 1);
            add("RX", decoder.decode(result.value, { stream: true }));
          }
        } catch (e) {
          if (!closing.current) setError(String(e));
        } finally {
          r.releaseLock();
          reader.current = null;
          if (!closing.current) {
            try {
              await p.close();
            } catch {}
            port.current = null;
            setConnected(false);
          }
        }
      })();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function send(value: string) {
    const w = port.current?.writable;
    if (!w || !value) return;
    try {
      const writer = w.getWriter();
      try {
        await writer.write(new TextEncoder().encode(value + "\n"));
        setTx((n) => n + 1);
        add("TX", value);
      } finally {
        writer.releaseLock();
      }
    } catch (e) {
      setError(String(e));
    }
  }
  useEffect(
    () => () => {
      void disconnect();
    },
    [],
  );
  return {
    connected,
    busy,
    error,
    clearError: () => setError(""),
    toggle,
    send,
    log,
    add,
    clear: () => setLog([]),
    rx,
    tx,
  };
}
export type Device = ReturnType<typeof useDevice>;
