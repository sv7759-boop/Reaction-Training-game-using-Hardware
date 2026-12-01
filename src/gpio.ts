export const GPIO = {
  player1: { red: 13, green: 14, blue: 27, white: 26 },
  player2: { red: 25, green: 33, blue: 32, white: 23 },
  leds: { red: 18, green: 19, blue: 21, white: 22 },
  ir: { player1: 34, player2: 35 },
  ultrasonic: { trig: 17, echo: 16 },
} as const;

export const wireColors = {
  red: "#ff717e",
  green: "#a9ed64",
  blue: "#68adff",
  white: "#dbe3ee",
};
