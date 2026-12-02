/// <reference types="vite/client" />
import { useState } from "react";
import { Braces, ChevronDown, Copy, Download } from "lucide-react";
import sketch from "../firmware/ReactionArena/ReactionArena.ino?raw";

const fileName = "ReactionArena.ino";
const downloadUrl = "data:text/plain;charset=utf-8," + encodeURIComponent(sketch);
const expectedReady = '{"type":"ready","device":"reaction-arena","protocol":2,"firmware":"2.0.0","id":0}';

const firmwareTopics = [
  ["GPIO initialization", "The firmware sets each LED output LOW at startup and enables internal pull-ups on the six button inputs. The two IR inputs require defined external logic levels."],
  ["Button debouncing", "Each channel tracks its own candidate reading. After 18 ms of stability, the firmware reports a press or release with the time the stable transition began."],
  ["Sensor sampling", "Enable each installed IR channel and set its detection polarity. Diagnostics receives debounced digital levels. The board triggers the ultrasonic sensor every 200 ms, captures echo edges by interrupt and reports a missing echo after 30 ms."],
  ["LED control", "The browser addresses each colour individually or clears the whole bank. The board confirms accepted commands and can report its output state. Check that the physical LED actually lights during its test."],
  ["JSON communication", "The USB serial link carries one JSON object per line at 115200 baud. Commands carry identifiers so the browser can match responses. A compatible handshake verifies the device and protocol version."],
  ["Reaction timing", "Input events use the board’s 64-bit microsecond timer. The ultrasonic interrupt measures pulse width with unsigned subtraction across a 32-bit timer wrap. Hardware rounds use the same board clock for the LED cue and input timestamps."],
];

const uploadErrors = [
  ["No port appears", "Use a USB data cable. In your operating system, look for the board’s USB-to-serial bridge. Install the driver for the bridge fitted to your development board if needed."],
  ["Failed to connect or timed out", "Select the correct port and board. For boards with BOOT and EN buttons, hold BOOT while the uploader is connecting, tap EN, and release BOOT once writing begins."],
  ["Port busy or access denied", "Disconnect the web console and close other serial applications before uploading. Close Arduino Serial Monitor and Serial Plotter before connecting from the browser."],
  ["ArduinoJson.h missing", "Open Arduino Library Manager, install ArduinoJson by Benoit Blanchon and select version 7.4.3, then verify the sketch again."],
  ["Serial port opens but verification fails", "Confirm the uploaded sketch and port. At 115200 baud, press EN to check the startup line below. Close the monitor, reconnect from the browser and allow time for the board to reset."],
];

function highlight(text: string) {
  const tokens = /(\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|^\s*#\w+|\b(?:void|const|constexpr|static|volatile|bool|char|float|enum|struct|class|unsigned|long|int|size_t|u?int(?:8|16|32|64)_t|return|break|continue|if|else|switch|case|for|while|true|false|nullptr)\b|\b(?:0[xX][\da-fA-F]+|\d+(?:\.\d+)?)[uUlLfF]*\b)/gm;
  return text.split(tokens).map((token, index) => {
    if (index % 2 === 0) return token;
    const type = token.startsWith("/") ? "comment" : /^["']/.test(token) ? "string" : /^\d/.test(token) ? "number" : "keyword";
    return <span key={index} className={"fw-" + type}>{token}</span>;
  });
}

export default function FirmwareGuide() {
  const [sourceOpen, showSource] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [topic, setTopic] = useState(0);
  async function copySketch() {
    try {
      await navigator.clipboard.writeText(sketch);
      setCopyStatus("Complete sketch copied.");
    } catch {
      showSource(true);
      setCopyStatus("Clipboard unavailable. Select the sketch below and copy it manually.");
    }
  }
  return (
    <section className="hw-panel fw-guide" id="firmware">
      <div className="hw-head fw-head">
        <div><Braces size={18} /><h2>ESP32 firmware</h2></div>
        <div className="fw-actions">
          <button className="hw-link" onClick={copySketch}><Copy size={15} />Copy complete sketch</button>
          <a className="hw-link" download={fileName} href={downloadUrl}><Download size={15} />Download .ino</a>
        </div>
      </div>
      <div className="fw-body">
        {copyStatus && <p role="status" className="fw-status">{copyStatus}</p>}
        <button className="fw-file" aria-expanded={sourceOpen} aria-controls="fw-source" onClick={() => showSource(!sourceOpen)}>
          <span><Braces size={16} />{fileName}</span><span>{sourceOpen ? "Hide source" : "View source"}<ChevronDown size={16} className={sourceOpen ? "fw-up" : undefined} /></span>
        </button>
        <div id="fw-source" hidden={!sourceOpen}>{sourceOpen && <pre tabIndex={0} aria-label="Arduino firmware source"><code>{highlight(sketch)}</code></pre>}</div>
        <details className="hw-detail" open>
          <summary>Upload from Arduino IDE</summary>
          <ol>
            <li>Download the sketch into a folder named <code>ReactionArena</code>. Open <code>ReactionArena.ino</code> in Arduino IDE.</li>
            <li>Under Preferences, add <code>https://espressif.github.io/arduino-esp32/package_esp32_index.json</code> to Additional Boards Manager URLs. In Boards Manager, install <b>esp32 by Espressif Systems 3.3.0</b>. In Library Manager, install <b>ArduinoJson 7.4.3</b> by Benoit Blanchon.</li>
            <li>Connect the board using a USB data cable. Under Tools, select your board and serial port. Use <b>ESP32 Dev Module</b> for a compatible generic classic ESP32-WROOM-32 board. Disconnect the web console, verify the sketch, then choose Upload.</li>
            <li>Open Serial Monitor at <b>115200 baud</b> and press EN to see the expected startup message. Field order may vary.</li>
          </ol>
          <pre className="fw-sample" aria-label="Expected serial output"><code>{expectedReady}</code></pre>
          <p>Close Serial Monitor. Open Reaction Arena in desktop Chrome or Edge on localhost or HTTPS. Switch to hardware mode, select Connect Device and choose the board’s serial port. Wait for firmware verification before starting Hardware Diagnostics.</p>
          <p className="fw-links"><a href="https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html" target="_blank" rel="noreferrer">Espressif installation guide ↗</a><a href="https://arduinojson.org/v7/how-to/install-arduinojson/" target="_blank" rel="noreferrer">ArduinoJson installation ↗</a></p>
        </details>
        <details className="hw-detail">
          <summary>How the sketch works</summary>
          <div className="hw-tabs fw-topics">{firmwareTopics.map(([title], i) => <button key={title} className={topic === i ? "active" : ""} aria-pressed={topic === i} onClick={() => setTopic(i)}>{title}</button>)}</div>
          <p>{firmwareTopics[topic][1]}</p>
        </details>
        <details className="hw-detail">
          <summary>Upload and connection troubleshooting</summary>
          {uploadErrors.map(([title, answer]) => <details key={title} className="fw-error"><summary>{title}</summary><p>{answer}</p></details>)}
        </details>
      </div>
    </section>
  );
}
