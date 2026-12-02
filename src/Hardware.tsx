import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckSquare,
  Cpu,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { GPIO, wireColors } from "./gpio";
import FirmwareGuide from "./FirmwareGuide";
import "./hardware.css";

const tabs = [
  "ESP32 pinout",
  "Player 1 controller",
  "Player 2 controller",
  "Shared LEDs",
  "IR sensors",
  "Ultrasonic sensor",
  "Complete circuit",
];
type Part = {
  id: string;
  name: string;
  color: string;
  pin: number;
  group: number;
  kind: "button" | "led" | "ir" | "sonar";
};
const parts: Part[] = [];
for (const [index, bank] of [GPIO.player1, GPIO.player2, GPIO.leds].entries()) {
  for (const [key, pin] of Object.entries(bank)) {
    parts.push({
      id: index + key,
      name:
        (index === 2 ? "" : "P" + (index + 1) + " ") +
        key[0].toUpperCase() +
        key.slice(1) +
        (index === 2 ? " LED" : " button"),
      color: wireColors[key as keyof typeof wireColors],
      pin,
      group: index + 1,
      kind: index === 2 ? "led" : "button",
    });
  }
}
for (const [index, pin] of Object.values(GPIO.ir).entries())
  parts.push({
    id: "ir" + index,
    name: "P" + (index + 1) + " IR sensor",
    pin,
    group: 4,
    kind: "ir",
    color: "#65deca",
  });
parts.push({
  id: "ultra",
  name: "HC-SR04",
  pin: GPIO.ultrasonic.trig,
  group: 5,
  kind: "sonar",
  color: "#e8b763",
});

const instructions = [
  [
    "Disconnect USB and external power before making connections.",
    "Read the module marking and match the GPIO labels to your development board. Check that the assigned pins are broken out and free, including TRIG and ECHO on boards with PSRAM.",
    "Identify the GND, regulated 3.3 V and 5 V rails. Check polarity and continuity before applying power.",
  ],
  ...[1, 2].map((p) => [
    "Identify the two normally open contacts of each P" +
      p +
      " button with a continuity meter. On a four-leg switch, choose contacts that close only when pressed.",
    "Run one contact of each switch to its colour-matched GPIO in the table. Run the other contact to the common ground rail.",
    "The sketch configures each button GPIO as INPUT_PULLUP. Idle reads HIGH and pressing reads LOW.",
  ]),
  [
    "Find each LED anode and cathode using its markings or a diode tester.",
    "Fit a separate 1 kΩ series resistor from each assigned GPIO to its LED anode.",
    "Connect each cathode to common GND. Verify polarity and resistor values before power-up.",
  ],
  [
    "Read the exact IR module specification. This diagram assumes a 3.3 V compatible supply and output. Confirm both before wiring.",
    "Connect VCC to 3.3 V and GND to the common rail only for a compatible module. Measure the OUT levels independently before connecting the ESP32.",
    "Connect each verified 3.3 V logic OUT to its assigned input. These pins have no internal pull resistors. For an open-collector output use an external pull-up to 3.3 V sized for the module. Level-shift any 5 V output first.",
    "In Hardware Diagnostics, enable only installed IR channels and select the active level for each sensor. Compare the raw signal with an object present and absent.",
  ],
  [
    "Verify the HC-SR04 variant supports 5 V power and accepts a 3.3 V TRIG signal. Connect its VCC to a verified 5 V rail and its GND to common GND.",
    "Connect TRIG to its GPIO. Wire ECHO through 1 kΩ (1%) to the divider junction. Fit 1.5 kΩ (1%) from the junction to common GND.",
    "With the ECHO GPIO disconnected, measure the ESP32 I/O supply and check the divider waveform on an oscilloscope while triggering the sensor. At a 3.3 V I/O supply, target a HIGH between 2.48 V and 3.3 V. Power off before connecting the verified junction to the input.",
  ],
];
const ground = "#a3b1c4",
  supply = "#ffc067",
  lowSupply = "#e28adb";
function rows(p: Part) {
  const io = "GPIO " + p.pin;
  if (p.kind === "button")
    return [
      [io, p.name + " contact A", "INPUT_PULLUP"],
      [p.name + " contact B", "Common GND", "Normally open"],
    ];
  if (p.kind === "led")
    return [
      [io, "1 kΩ → " + p.name + " anode", "Output"],
      [p.name + " cathode", "Common GND", "Return"],
    ];
  if (p.kind === "ir")
    return [
      [p.name + " OUT", io, "Verified 3.3 V logic"],
      ["3.3 V", p.name + " VCC", "Verify module rating"],
      [p.name + " GND", "Common GND", "Return"],
    ];
  return [
    [io, "HC-SR04 TRIG", "Output"],
    ["HC-SR04 ECHO", "1 kΩ → divider junction", "Upper leg · 1%"],
    ["Divider junction", "GPIO " + GPIO.ultrasonic.echo, "Protected input"],
    ["Divider junction", "1.5 kΩ → common GND", "Lower leg · 1%"],
    ["5 V", "HC-SR04 VCC", "Supply"],
    ["HC-SR04 GND", "Common GND", "Return"],
  ];
}
function Line({ d, c }: { d: string; c: string }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={c}
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
  );
}
function Pin({
  x,
  y,
  label,
  c = ground,
}: {
  x: number;
  y: number;
  label: string;
  c?: string;
}) {
  return (
    <g>
      <circle cx={x} cy={y} r="4" fill={c} />
      <text x={x} y={y - 12} textAnchor="middle" fill={c}>
        {label}
      </text>
    </g>
  );
}
const resistorBands = {
  "1 kΩ": ["#764631", "#201e20", "#201e20", "#764631", "#764631"],
  "1.5 kΩ": ["#764631", "#347d4c", "#201e20", "#764631", "#764631"],
};
function Resistor({ x, y, value }: { x: number; y: number; value: keyof typeof resistorBands }) {
  const bands = resistorBands[value];
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-24" y="-6" width="48" height="12" rx="4" fill="#c9b283" />
      {bands.map((color, i) => (
        <path
          key={i}
          d={`M${i === bands.length - 1 ? 17 : -16 + i * 7} -6v12`}
          stroke={color}
          strokeWidth="4"
        />
      ))}
      <text y="-14" textAnchor="middle">
        {value}
      </text>
    </g>
  );
}
function Circuit({ part: p }: { part: Part }) {
  const io = "GPIO " + p.pin;
  if (p.kind === "button" || p.kind === "led")
    return (
      <g>
        <Pin x={74} y={57} label={io} c={p.color} />
        <Line
          d={p.kind === "button" ? "M74 57H337" : "M74 57H198 M246 57H332"}
          c={p.color}
        />
        {p.kind === "button" ? (
          <g>
            <rect
              x="324"
              y="26"
              width="83"
              height="50"
              rx="6"
              fill="#202a35"
              stroke="#516273"
            />
            <rect x="346" y="17" width="38" height="12" rx="3" fill={p.color} />
            <g fill={p.color}>
              <circle cx="337" cy="57" r="3" />
              <circle cx="394" cy="57" r="3" />
            </g>
            <Line d="M337 57l48 -17" c={p.color} />
          </g>
        ) : (
          <g>
            <Resistor x={222} y={57} value="1 kΩ" />
            <path
              d="M332 57v-11h22v11 M334 45v-9a9 9 0 0 1 18 0v9z"
              fill={p.color}
              stroke={p.color}
            />
            <text x="324" y="74">
              A
            </text>
            <text x="352" y="74">
              K
            </text>
          </g>
        )}
        <Line
          d={p.kind === "button" ? "M394 57H577" : "M354 57H577"}
          c={ground}
        />
        <Pin x={577} y={57} label="GND" />
        <text x="674" y="60" textAnchor="end">
          {p.name}
        </text>
      </g>
    );
  const sonar = p.kind === "sonar";
  return (
    <g>
      <rect
        x="432"
        y="22"
        width="176"
        height={sonar ? 155 : 109}
        rx="6"
        fill="#123638"
        stroke="#2b7671"
      />
      <text x="524" y="45" textAnchor="middle">
        {p.name}
      </text>
      {(sonar ? [493, 555] : [510, 542]).map((x, i) => (
        <g key={x}>
          <circle
            cx={x}
            cy="76"
            r={sonar ? 22 : 12}
            fill={sonar ? "#8795a4" : i ? "#332b47" : "#c5d9f4"}
            stroke="#c8d5de"
          />
          <circle
            cx={x}
            cy="76"
            r={sonar ? 16 : 7}
            fill={sonar ? "#22303c" : "#65758f"}
          />
        </g>
      ))}
      <Line d="M74 50H432" c={p.color} />
      <Pin x={74} y={50} label={io} c={p.color} />
      <text x="438" y="54">
        {sonar ? "TRIG" : "OUT"}
      </text>
      <Line d="M74 96H432" c={sonar ? supply : lowSupply} />
      <Pin
        x={74}
        y={96}
        label={sonar ? "5 V" : "3.3 V"}
        c={sonar ? supply : lowSupply}
      />
      <text x="438" y="101">
        VCC
      </text>
      <Line d="M432 120H74" c={ground} />
      <circle cx="74" cy="120" r="4" fill={ground} />
      <text x="36" y="125">
        GND
      </text>
      <text x="438" y="125">
        GND
      </text>
      {sonar && (
        <g>
          <text x="438" y="157">
            ECHO
          </text>
          <Line d="M432 153H378" c={supply} />
          <Line d="M330 153H74" c="#7cb5ff" />
          <Resistor x={354} y={153} value="1 kΩ" />
          <Pin
            x={74}
            y={153}
            label={"GPIO " + GPIO.ultrasonic.echo}
            c="#7cb5ff"
          />
          <Line d="M246 153v37h61" c="#7cb5ff" />
          <Line d="M355 190h79" c={ground} />
          <circle cx="246" cy="153" r="4" fill="#7cb5ff" />
          <Resistor x={331} y={190} value="1.5 kΩ" />
          <Pin x={434} y={190} label="GND" />
        </g>
      )}
    </g>
  );
}
function Pinout({
  choose,
  selected,
}: {
  choose: (p: Part) => void;
  selected: string;
}) {
  const pins = parts.flatMap((p) =>
    p.kind === "sonar"
      ? [
          { p, pin: p.pin, label: "HC-SR04 TRIG" },
          { p, pin: GPIO.ultrasonic.echo, label: "HC-SR04 ECHO" },
        ]
      : [{ p, pin: p.pin, label: p.name }],
  );
  return (
    <g>
      <rect
        x="279"
        y="20"
        width="152"
        height="291"
        rx="9"
        fill="#15353b"
        stroke="#599490"
      />
      <rect x="305" y="35" width="100" height="97" rx="3" fill="#83929d" />
      <path d="M315 60h80m-80 7h80m-80 7h80" stroke="#abbbc2" />
      <text
        x="355"
        y="103"
        textAnchor="middle"
        style={{ fill: "#18272d", fontWeight: "bold" }}
      >
        ESP32
      </text>
      <rect
        x="321"
        y="154"
        width="68"
        height="52"
        rx="2"
        fill="#101c23"
        stroke="#476170"
      />
      <path d="M335 166h42m-42 6h28" stroke="#698190" />
      <rect x="334" y="289" width="42" height="25" rx="3" fill="#90a1ae" />
      {pins.map(({ p, pin, label }, i) => {
        const sideLength = Math.ceil(pins.length / 2);
        const right = i >= sideLength,
          y = 54 + (i % sideLength) * 31,
          x = right ? 419 : 291;
        return (
          <g
            key={pin}
            tabIndex={0}
            role="button"
            aria-label={label + " GPIO " + pin}
            onClick={() => choose(p)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                choose(p);
              }
            }}
            opacity={!selected || selected === p.id ? 1 : 0.5}
          >
            <rect
              x={right ? 412 : 35}
              y={y - 14}
              width="267"
              height="27"
              fill="transparent"
            />
            <text
              x={right ? 543 : 165}
              y={y + 4}
              textAnchor={right ? "start" : "end"}
            >
              {label}
            </text>
            <text
              x={right ? 478 : 230}
              y={y - 5}
              textAnchor="middle"
              fill={p.color}
            >
              IO{pin}
            </text>
            <Line d={`M${right ? 536 : 174} ${y + 1}H${x}`} c={p.color} />
            <circle cx={x} cy={y + 1} r="4" fill={p.color} />
          </g>
        );
      })}
    </g>
  );
}
function stepId(group: number, step: number) {
  // Earlier builds used a different divider. Require both revised checks again.
  if (group === 3) return `3-led-v2-${step}`;
  return group === 5 && step > 0 ? `5-echo-v2-${step}` : `${group}-${step}`;
}
function readChecklist(): string[] {
  try {
    const data = JSON.parse(localStorage.getItem("ra.wiring.checks") || "[]");
    const valid = new Set(instructions.flatMap((steps, group) => steps.map((_, i) => stepId(group, i))));
    return Array.isArray(data) ? data.filter((v) => valid.has(v)) : [];
  } catch {
    return [];
  }
}
export default function Hardware() {
  const [tab, setTab] = useState(0),
    [selected, select] = useState(""),
    [checks, check] = useState<string[]>(readChecklist),
    [zoom, setZoom] = useState(1),
    [pan, setPan] = useState([0, 0]),
    [full, fullscreen] = useState(false);
  const drag = useRef<{ x: number; y: number; origin: number[] } | null>(null);
  const viewer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try {
      localStorage.setItem("ra.wiring.checks", JSON.stringify(checks));
    } catch {}
  }, [checks]);
  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") fullscreen(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [full]);
  const reset = () => {
    setPan([0, 0]);
    setZoom(1);
    viewer.current?.scrollTo(0, 0);
  };
  const changeTab = (t: number) => {
    setTab(t);
    select("");
    reset();
  };
  const visible = parts.filter(
    (p) => tab === 0 || tab === 6 || p.group === tab,
  );
  let height = 18;
  const levels = visible.map((p) => {
    let top = height;
    height += p.kind === "sonar" ? 224 : p.kind === "ir" ? 152 : 97;
    return top;
  });
  const tableParts = visible.filter((p) => !selected || p.id === selected);
  const groups = tab === 6 ? [0, 1, 2, 3, 4, 5] : [tab];
  const toggle = (id: string) =>
    check((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id],
    );
  return (
    <div className="hw">
      <div className="hw-warn">
        <AlertTriangle size={19} />
        <div>
          <strong>Unverified hardware configuration</strong>
          <span>
            Provisional ESP32-WROOM-32 pin assignments. Confirm your board
            variant, module ratings and pin labels before applying power. This
            circuit has not been physically tested.
          </span>
        </div>
      </div>
      <div className="hw-tabs" aria-label="Wiring views">
        {tabs.map((t, i) => (
          <button
            key={t}
            className={i === tab ? "active" : ""}
            aria-pressed={i === tab}
            onClick={() => changeTab(i)}
          >
            {t}
          </button>
        ))}
        <a href="#firmware" className="hw-firmware-jump">Firmware &amp; upload</a>
      </div>
      <section
        className={"hw-panel hw-schematic" + (full ? " hw-full" : "")}
        role={full ? "dialog" : undefined}
        aria-label={tabs[tab] + " schematic"}
      >
        <div className="hw-head">
          <div>
            <Cpu size={18} />
            <h2>{tabs[tab]}</h2>
          </div>
          <div className="hw-tools">
            <button
              title="Zoom out"
              aria-label="Zoom out"
              disabled={zoom <= 0.6}
              onClick={() => setZoom((v) => Math.max(0.6, v - 0.2))}
            >
              <Minus size={16} />
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button
              title="Zoom in"
              aria-label="Zoom in"
              disabled={zoom >= 2.6}
              onClick={() => setZoom((v) => Math.min(2.6, v + 0.2))}
            >
              <Plus size={16} />
            </button>
            <button title="Reset view" aria-label="Reset view" onClick={reset}>
              <RotateCcw size={15} />
            </button>
            <button
              title={full ? "Close full screen" : "Full screen"}
              aria-label={full ? "Close full screen" : "Full screen"}
              onClick={() => fullscreen(!full)}
            >
              {full ? <X size={16} /> : <Maximize2 size={16} />}
            </button>
          </div>
        </div>
        <div
          className={"hw-canvas" + (tab === 0 ? " hw-pinmap" : "")}
          ref={viewer}
          onPointerDown={(e) => {
            if (
              e.button !== 0 ||
              (e.target as Element).closest("[role=button]")
            )
              return;
            drag.current = { x: e.clientX, y: e.clientY, origin: pan };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current)
              setPan([
                drag.current.origin[0] + e.clientX - drag.current.x,
                drag.current.origin[1] + e.clientY - drag.current.y,
              ]);
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
          <svg
            aria-label={tabs[tab] + " electrical diagram"}
            viewBox={"0 0 710 " + (tab === 0 ? 334 : height)}
            style={{
              width: zoom * 100 + "%",
              height: tab === 0 ? zoom * 100 + "%" : undefined,
              transform: `translate(${pan[0]}px,${pan[1]}px)`,
            }}
          >
            {tab === 0 ? (
              <Pinout
                selected={selected}
                choose={(p) => select(selected === p.id ? "" : p.id)}
              />
            ) : (
              visible.map((p, i) => (
                <g key={p.id} transform={"translate(0 " + levels[i] + ")"}>
                  <rect
                    x="18"
                    y="0"
                    width="674"
                    height={(levels[i + 1] ?? height) - levels[i] - 7}
                    rx="4"
                    fill={selected === p.id ? "#142630" : "#111a23"}
                    stroke={selected === p.id ? p.color : "#25313e"}
                  />
                  <g
                    role="button"
                    tabIndex={0}
                    aria-label={"Select " + p.name}
                    onClick={() => select(selected === p.id ? "" : p.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        select(selected === p.id ? "" : p.id);
                      }
                    }}
                    opacity={selected && selected !== p.id ? 0.43 : 1}
                  >
                    <rect
                      x="30"
                      width="650"
                      height={(levels[i + 1] ?? height) - levels[i] - 8}
                      fill="transparent"
                    />
                    <Circuit part={p} />
                  </g>
                </g>
              ))
            )}
          </svg>
        </div>
        <div className="hw-caption">
          {tab === 0
            ? "Logical pin map · physical header positions vary"
            : "Matching rail labels share a net · filled dots mark junctions"}
          <span>Drag background to pan · select a component</span>
        </div>
      </section>
      <div className="hw-lower">
        <section className="hw-panel">
          <div className="hw-head">
            <h2>Connection table</h2>
            {selected && (
              <button className="hw-link" onClick={() => select("")}>
                Show all
              </button>
            )}
          </div>
          <div className="hw-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>From</th>
                  <th>To</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {tableParts.flatMap((p) =>
                  rows(p).map(([from, to, detail], i) => (
                    <tr key={p.id + i}>
                      <td>{from}</td>
                      <td>{to}</td>
                      <td>{detail}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        </section>
        <section className="hw-panel">
          <div className="hw-head">
            <div>
              <CheckSquare size={16} />
              <h2>Assembly checklist</h2>
            </div>
          </div>
          <div className="hw-steps">
            {groups.map((g) => (
              <div key={g}>
                {tab === 6 && <h3>{tabs[g]}</h3>}
                {instructions[g].map((s, i) => (
                  <label key={s}>
                    <input
                      type="checkbox"
                      checked={checks.includes(stepId(g, i))}
                      onChange={() => toggle(stepId(g, i))}
                    />
                    <span>{s}</span>
                  </label>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
      {(tab === 5 || tab === 6) && (
        <details className="hw-detail">
          <summary>How the ECHO divider protects the input</summary>
          <p>The unloaded divider scales ECHO by 1.5 ÷ (1 + 1.5) = 0.60. A 5.0 V HIGH therefore gives 3.0 V. For an ECHO HIGH of 4.75–5.25 V and independent ±1% resistors, the calculated junction is 2.83–3.18 V. After connecting the verified junction, recheck the loaded waveform with the sketch running.</p>
          <p>Espressif specifies a HIGH threshold of 0.75 × VDD (2.475 V at 3.3 V) and a maximum HIGH input of VDD + 0.3 V. This design keeps the predicted peak below the nominal 3.3 V rail. Keep the ESP32 powered while driving its inputs. <a href="https://www.espressif.com/sites/default/files/documentation/esp32-wroom-32_datasheet_en.pdf" target="_blank" rel="noreferrer">ESP32-WROOM-32 datasheet, DC characteristics ↗</a></p>
        </details>
      )}
      <FirmwareGuide />
      <aside className="hw-reference">
        Use a common ground. Never connect a 5 V output directly to an ESP32
        GPIO.{" "}
        <a
          href="https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-reference/peripherals/gpio.html"
          target="_blank"
          rel="noreferrer"
        >
          Espressif GPIO reference ↗
        </a>
      </aside>
    </div>
  );
}
