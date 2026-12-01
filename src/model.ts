export const modes = [
  {
    id: "reflex",
    name: "Reflex Rush",
    type: "Reaction speed",
    gear: "Buttons + LEDs",
    difficulty: "Easy",
    color: "#c1fa63",
    desc: "Hit the matching button as soon as the signal lights up.",
  },
  {
    id: "memory",
    name: "Memory Clash",
    type: "Sequence recall",
    gear: "Buttons + LEDs",
    difficulty: "Medium",
    color: "#a797ff",
    desc: "Watch the color sequence, then replay it in order.",
  },
  {
    id: "quick",
    name: "Quick Draw",
    type: "Touchless duel",
    gear: "IR sensors",
    difficulty: "Easy",
    color: "#54e9fa",
    desc: "Break your sensor beam the instant the draw signal appears.",
  },
  {
    id: "precision",
    name: "Precision Master",
    type: "Distance control",
    gear: "Ultrasonic sensor",
    difficulty: "Hard",
    color: "#ffa86b",
    desc: "Match the target distance and lock in your reading.",
  },
] as const;
export type Mode = (typeof modes)[number];
export type Settings = {
  names: [string, string];
  rounds: number;
  difficulty: string;
  sound: boolean;
  animation: boolean;
  simulation: boolean;
};
export const defaults: Settings = {
  names: ["Player 1", "Player 2"],
  rounds: 3,
  difficulty: "Standard",
  sound: true,
  animation: true,
  simulation: true,
};
export type Match = {
  id: number;
  mode: string;
  names: string[];
  scores: number[];
  times: number[][];
  simulated: true;
};
export function read<T>(key: string, fallback: T): T {
  try {
    return (
      JSON.parse(localStorage.getItem("arena." + key) || "null") ?? fallback
    );
  } catch {
    return fallback;
  }
}
export function save(key: string, data: unknown) {
  try {
    localStorage.setItem("arena." + key, JSON.stringify(data));
  } catch {}
}
export const colors = ["Red", "Green", "Blue", "White"];
export const inks = ["#ff6878", "#b6ef63", "#59bdff", "#e7ecff"];
