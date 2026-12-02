export const GPIO = {
  player1: { red: 13, green: 14, blue: 27 },
  player2: { red: 25, green: 33, blue: 32 },
  leds: { red: 18, green: 19, blue: 21 },
  ir: { player1: 34, player2: 35 },
  ultrasonic: { trig: 17, echo: 16 },
} as const;

export const wireColors = {
  red: "#ff717e",
  green: "#a9ed64",
  blue: "#68adff",
};
