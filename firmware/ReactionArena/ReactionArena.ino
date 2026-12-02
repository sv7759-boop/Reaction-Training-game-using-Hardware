#include <Arduino.h>
#include <ArduinoJson.h>
#include <esp_timer.h>

// Pin order matches src/gpio.ts. The protocol tests check this mapping.
constexpr uint8_t BUTTONS[] = {13, 14, 27, 25, 33, 32};
constexpr uint8_t LEDS[] = {18, 19, 21};
constexpr uint8_t IR[] = {34, 35};
// ECHO must pass through a divider: 1 kΩ upper, 1.5 kΩ to GND, both ±1%.
constexpr uint8_t TRIG = 17, ECHO = 16;
constexpr uint8_t PROTOCOL = 2;
const char* VERSION = "2.0.0";

struct Input {
  bool stable, candidate;
  uint64_t since;
};
Input buttons[6]{}, infrared[2]{};
bool led[3]{}, enabled[2]{}, activeHigh[2]{};
bool paired = false, running = false;
uint64_t lastHost = 0, lastTrigger = 0, lastStep = 0;
int sequenceStep = -1;

enum class Mode { Reflex, Memory, Quick, Precision };
enum class Stage { Clear, Wait, Show, Go };
struct Arena {
  uint32_t id = 0;
  Mode mode = Mode::Reflex;
  Stage stage = Stage::Wait;
  uint64_t begun = 0, next = 0, clearSince = 0;
  int colors[8]{}, length = 0, step = 0, level = 0;
  bool lit = false;
  bool high[2]{};
} game;

void sample(Input& input, bool raw, int i, bool isButton, uint64_t now);

// Record pulse edges even while a serial frame is being processed.
portMUX_TYPE echoLock = portMUX_INITIALIZER_UNLOCKED;
volatile bool armed = false, risingSeen = false, pulseReady = false;
volatile uint32_t rise = 0, pulse = 0;
bool waiting = false;
void ARDUINO_ISR_ATTR captureEcho() {
  portENTER_CRITICAL_ISR(&echoLock);
  if (armed) {
    uint32_t now = micros();
    if (digitalRead(ECHO)) {
      rise = now;
      risingSeen = true;
    } else if (risingSeen) {
      pulse = now - rise; // unsigned subtraction handles micros() wrap
      pulseReady = true;
      armed = false;
    }
  }
  portEXIT_CRITICAL_ISR(&echoLock);
}

void emit(JsonDocument& d) {
  serializeJson(d, Serial);
  Serial.write('\n');
}
void ready(uint32_t id) {
  JsonDocument d;
  d["type"] = "ready"; d["device"] = "reaction-arena";
  d["protocol"] = PROTOCOL; d["firmware"] = VERSION; d["id"] = id;
  emit(d);
}
void reply(const char* type, uint32_t id, const char* message = nullptr) {
  JsonDocument d;
  d["type"] = type; d["id"] = id;
  if (message) d["message"] = message;
  emit(d);
}
void setLed(int i, bool on) {
  led[i] = on;
  digitalWrite(LEDS[i], on ? HIGH : LOW);
}
void setAll(bool on) {
  for (int i = 0; i < 3; ++i) setLed(i, on);
}
void status(uint32_t id) {
  JsonDocument d;
  d["type"] = "status"; d["id"] = id; d["running"] = running;
  for (int i = 0; i < 6; ++i) d["buttons"].add(buttons[i].stable);
  for (int i = 0; i < 3; ++i) d["leds"].add(led[i]);
  for (int i = 0; i < 2; ++i) {
    d["enabled"].add(enabled[i]); d["high"].add(activeHigh[i]);
    d["raw"].add(infrared[i].stable ? 1 : 0);
  }
  emit(d);
}
void stopTests() {
  game.id = 0;
  running = false;
  sequenceStep = -1;
  setAll(false);
  digitalWrite(TRIG, LOW);
  portENTER_CRITICAL(&echoLock);
  armed = pulseReady = risingSeen = false;
  portEXIT_CRITICAL(&echoLock);
  waiting = false;
}
void resetState() {
  stopTests();
  for (int i = 0; i < 2; ++i) enabled[i] = activeHigh[i] = false;
}

bool beamClear(int i) {
  return infrared[i].stable != game.high[i] && digitalRead(IR[i]) != game.high[i];
}

void phase(const char* name, uint64_t at, int color = -1) {
  JsonDocument d;
  d["type"] = "game_phase"; d["roundId"] = game.id;
  d["phase"] = name; d["us"] = at; d["color"] = color;
  if (!strcmp(name, "wait")) {
    unsigned held = 0;
    if (game.mode == Mode::Reflex || game.mode == Mode::Memory)
      for (int i = 0; i < 6; ++i)
        if (buttons[i].stable || !digitalRead(BUTTONS[i])) held |= 1U << i;
    d["held"] = held;
  }
  if (!strcmp(name, "clear"))
    d["held"] = (!beamClear(0) ? 1 : 0) | (!beamClear(1) ? 2 : 0);
  if (!strcmp(name, "go") && game.mode == Mode::Memory)
    for (int i = 0; i < game.length; ++i) d["sequence"].add(game.colors[i]);
  emit(d);
}

bool startArena(JsonDocument& d) {
  if (!d["roundId"].is<uint32_t>() || !d["roundId"].as<uint32_t>() ||
      !d["level"].is<int>() || !d["round"].is<int>() ||
      !d["mode"].is<const char*>()) return false;
  int level = d["level"], round = d["round"];
  if (level < 0 || level > 2 || round < 1 || round > 9) return false;
  const char* mode = d["mode"];
  Arena next;
  if (!strcmp(mode, "reflex")) next.mode = Mode::Reflex;
  else if (!strcmp(mode, "memory")) next.mode = Mode::Memory;
  else if (!strcmp(mode, "precision")) next.mode = Mode::Precision;
  else if (!strcmp(mode, "quick")) {
    next.mode = Mode::Quick;
    if (!d["polarities"].is<JsonArray>() || d["polarities"].size() != 2) return false;
    for (int i = 0; i < 2; ++i) {
      if (!d["polarities"][i].is<bool>()) return false;
      next.high[i] = d["polarities"][i];
    }
  } else return false;
  stopTests();
  next.id = d["roundId"];
  next.level = level;
  next.begun = esp_timer_get_time();
  next.next = next.begun + (next.mode == Mode::Precision ? 1400000 : random(1300000, 3200000));
  next.length = next.mode == Mode::Memory ? min(8, 2 + level + round) : 1;
  for (int i = 0; i < next.length; ++i) next.colors[i] = random(3);
  if (next.mode == Mode::Quick) {
    next.stage = Stage::Clear;
    for (int i = 0; i < 2; ++i) {
      bool raw = digitalRead(IR[i]);
      infrared[i] = {raw, raw, next.begun};
    }
  }
  game = next;
  phase(game.stage == Stage::Clear ? "clear" : "wait", game.begun);
  return true;
}

void cue(int color) {
  setAll(false);
  if (color >= 0) setLed(color, true);
}

void tickArena(uint64_t now) {
  if (now - game.begun >= 28000000 || (game.stage == Stage::Go && now >= game.next)) {
    phase("timeout", now);
    stopTests();
    return;
  }
  if (game.stage == Stage::Clear) {
    if (!beamClear(0) || !beamClear(1)) { game.clearSince = 0; return; }
    if (!game.clearSince) game.clearSince = now;
    if (now - game.clearSince < 250000) return;
    game.stage = Stage::Wait;
    game.next = now + random(1300000, 3200000);
    phase("wait", now);
    return;
  }
  if (now < game.next || game.stage == Stage::Go) return;
  if (game.mode == Mode::Quick && (!beamClear(0) || !beamClear(1))) return;
  if (game.mode == Mode::Memory && game.step < game.length) {
    game.stage = Stage::Show;
    const int color = game.lit ? -1 : game.colors[game.step];
    cue(color);
    phase("show", esp_timer_get_time(), color);
    if (game.lit) ++game.step;
    game.lit = !game.lit;
    game.next = esp_timer_get_time() + (game.lit ? 550000 - game.level * 90000 : 260000);
    return;
  }
  const int color = game.mode == Mode::Memory ? -1 : game.mode == Mode::Reflex ? game.colors[0] : 1;
  cue(color);
  const uint64_t at = esp_timer_get_time();
  game.stage = Stage::Go;
  // Leave time for a transition just before the response window closes to debounce.
  game.next = at + (game.mode == Mode::Reflex || game.mode == Mode::Quick ? 5000000 : 12000000) + 20000;
  phase("go", at, color);
}
void command(char* line) {
  JsonDocument d;
  if (deserializeJson(d, line, DeserializationOption::NestingLimit(3)) ||
      !d.is<JsonObject>() || !d["id"].is<uint32_t>() || !d["cmd"].is<const char*>()) {
    reply("error", 0, "Invalid command frame"); return;
  }
  uint32_t id = d["id"];
  const char* cmd = d["cmd"];
  if (!id) { reply("error", 0, "Expected positive id"); return; }
  lastHost = esp_timer_get_time();
  if (!strcmp(cmd, "hello")) {
    if (d["protocol"] != PROTOCOL) { reply("error", id, "Unsupported protocol"); return; }
    resetState(); paired = true; ready(id); return;
  }
  if (!paired) { reply("error", id, "Handshake required"); return; }
  if (!strcmp(cmd, "ping")) { reply("pong", id); return; }
  if (!strcmp(cmd, "status")) { status(id); return; }
  if (!strcmp(cmd, "game_start")) {
    if (game.id || !startArena(d)) reply("error", id, "Arena is busy or round configuration is invalid");
    else reply("ack", id);
    return;
  }
  if (!strcmp(cmd, "game_stop")) {
    if (game.id && d["roundId"] == game.id) stopTests();
    reply("ack", id);
    return;
  }
  if (game.id && strcmp(cmd, "stop")) {
    reply("error", id, "Hardware is reserved by the arena"); return;
  }
  int i = d["index"].is<int>() ? d["index"].as<int>() : -1;
  if (!strcmp(cmd, "start")) running = true;
  else if (!strcmp(cmd, "stop")) stopTests();
  else if (!strcmp(cmd, "reset")) resetState();
  else if (!running) { reply("error", id, "Start diagnostics first"); return; }
  else if (!strcmp(cmd, "led") && i >= 0 && i < 3 && d["on"].is<bool>()) {
    sequenceStep = -1; setLed(i, d["on"]);
  } else if (!strcmp(cmd, "all") && d["on"].is<bool>()) {
    sequenceStep = -1; setAll(d["on"]);
  } else if (!strcmp(cmd, "sequence")) {
    sequenceStep = 0; lastStep = esp_timer_get_time(); setAll(false); setLed(0, true);
  } else if (!strcmp(cmd, "ir") && i >= 0 && i < 2 &&
             d["enabled"].is<bool>() && d["high"].is<bool>()) {
    enabled[i] = d["enabled"]; activeHigh[i] = d["high"];
    bool raw = digitalRead(IR[i]);
    infrared[i] = {raw, raw, (uint64_t)esp_timer_get_time()};
  } else { reply("error", id, "Unknown command or invalid fields"); return; }
  reply("ack", id);
  status(0);
}
void readSerial() {
  static char line[256];
  static size_t used = 0;
  static bool discard = false;
  for (int budget = 0; budget < 96 && Serial.available(); ++budget) {
    char c = Serial.read();
    if (c == '\n') {
      if (discard) reply("error", 0, "Invalid or oversized line");
      else if (used) { line[used] = 0; command(line); }
      used = 0; discard = false;
    } else if (!discard && c != '\r') {
      if (!c || used == sizeof(line)-1) discard = true;
      else line[used++] = c;
    }
  }
}
void sample(Input& input, bool raw, int i, bool isButton, uint64_t now) {
  if (raw != input.candidate) { input.candidate = raw; input.since = now; }
  if (raw == input.stable || now - input.since < (isButton ? 18000U : 5000U)) return;
  input.stable = raw;
  if (!running && !game.id) return;
  JsonDocument d;
  d["type"] = isButton ? (raw ? "pressed" : "released") : "ir";
  d["index"] = i; d["us"] = input.since;
  if (game.id) d["roundId"] = game.id;
  if (!isButton) d["raw"] = raw ? 1 : 0;
  emit(d);
}
void sonar(uint64_t now) {
  if (!waiting && now - lastTrigger >= 200000) {
    lastTrigger = now; waiting = true;
    portENTER_CRITICAL(&echoLock);
    pulseReady = risingSeen = false; armed = true;
    portEXIT_CRITICAL(&echoLock);
    digitalWrite(TRIG, HIGH);
    delayMicroseconds(10); // Only the required trigger pulse. Never wait for an echo.
    digitalWrite(TRIG, LOW);
  }
  if (!waiting) return;
  bool expired = now - lastTrigger >= 30000;
  portENTER_CRITICAL(&echoLock);
  bool got = pulseReady;
  uint32_t width = pulse;
  if (got || expired) { armed = false; pulseReady = false; }
  portEXIT_CRITICAL(&echoLock);
  if (!got && !expired) return;
  waiting = false;
  float cm = width * 0.01715f;
  JsonDocument d;
  d["type"] = "distance"; d["us"] = now;
  if (game.id) d["roundId"] = game.id;
  if (!got) d["quality"] = "no_echo";
  else if (cm < 2 || cm > 400) d["quality"] = "out_of_range";
  else { d["quality"] = "valid"; d["cm"] = roundf(cm*10) / 10; }
  emit(d);
}
void setup() {
  Serial.setTxBufferSize(1024);
  Serial.begin(115200);
  for (int i = 0; i < 3; ++i) { pinMode(LEDS[i], OUTPUT); setLed(i, false); }
  for (int i = 0; i < 6; ++i) {
    pinMode(BUTTONS[i], INPUT_PULLUP);
    bool down = !digitalRead(BUTTONS[i]); buttons[i] = {down, down, 0};
  }
  for (auto pin : IR) pinMode(pin, INPUT);
  pinMode(TRIG, OUTPUT); digitalWrite(TRIG, LOW);
  pinMode(ECHO, INPUT_PULLDOWN);
  attachInterrupt(digitalPinToInterrupt(ECHO), captureEcho, CHANGE);
  ready(0);
}
void loop() {
  readSerial();
  uint64_t now = esp_timer_get_time();
  if (paired && now - lastHost > 6000000) { resetState(); paired = false; }
  for (int i = 0; i < 6; ++i) sample(buttons[i], !digitalRead(BUTTONS[i]), i, true, now);
  if (game.id) {
    if (game.mode == Mode::Quick)
      for (int i = 0; i < 2; ++i) sample(infrared[i], digitalRead(IR[i]), i, false, now);
    if (game.mode == Mode::Precision && game.stage == Stage::Go) sonar(now);
    tickArena(now);
    return;
  }
  if (!running) return;
  for (int i = 0; i < 2; ++i)
    if (enabled[i]) sample(infrared[i], digitalRead(IR[i]), i, false, now);
  if (sequenceStep >= 0 && now - lastStep >= 600000) {
    lastStep = now; setAll(false);
    if (++sequenceStep < 3) setLed(sequenceStep, true);
    else sequenceStep = -1;
    status(0);
  }
  sonar(now);
}
