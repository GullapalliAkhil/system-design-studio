/* Pitch-black canvas with a radiant, high-chroma accent set — colours are
   chosen to glow against true black rather than to sit quietly on grey.
   Kept in one place so the canvas SVG and the chrome stay in sync;
   main.jsx mirrors every key onto :root as a CSS custom property. */
export const T = {
  canvas: "#000000",
  surface: "#07080c",
  surface2: "#0e1016",
  surface3: "#171a23",
  border: "#20242f",
  borderMuted: "#12151c",
  text: "#f4f7ff",
  textMuted: "#98a3c0",
  textFaint: "#606b88",

  accent: "#3d9bff",
  accentSubtle: "#3d9bff1f",

  green: "#00f5a0",
  red: "#ff4365",
  yellow: "#ffd23f",
  purple: "#b388ff",
  orange: "#ff9f45",
  pink: "#ff5fb0",
  cyan: "#00e5ff",

  grid: "#171b24",
};

/* Paper is the other surface this design gets drawn on. These colours are
   chosen to glow against true black, which makes them washed out and — at
   label sizes — barely legible on white, so printing gets its own set and
   brings the component colours down into it rather than using them raw. */
export const PAPER = {
  canvas: "#ffffff",
  surface: "#f7f8fb",
  border: "#ccd2de",
  text: "#14161d",
  textMuted: "#4c566b",
  textFaint: "#7b8498",
  accent: "#1b64c4",
};

const hex = (c) => {
  const s = String(c || "").replace("#", "").slice(0, 6);
  const n = parseInt(s.length === 3 ? s.replace(/./g, (d) => d + d) : s.padEnd(6, "0"), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Blend two colours. `t` is how far to travel from `a` to `b`. */
export function mix(a, b, t) {
  const [r1, g1, b1] = hex(a);
  const [r2, g2, b2] = hex(b);
  const at = (x, y) => Math.round(x + (y - x) * t);
  return `#${[at(r1, r2), at(g1, g2), at(b1, b2)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * A canvas colour as it should appear on paper.
 *
 * The two near-white text tokens would vanish entirely, so they map to the
 * paper's own ink; everything else is darkened just enough to hold its hue
 * while staying readable on white.
 */
export function onPaper(c) {
  if (c === T.text) return PAPER.text;
  if (c === T.textMuted || c === T.textFaint) return PAPER.textMuted;
  return mix(c, "#0a0c12", 0.42);
}

/* Palette offered for edges, shapes and text. */
export const PALETTE = [
  T.textMuted,
  T.accent,
  T.green,
  T.yellow,
  T.red,
  T.purple,
  T.pink,
  T.cyan,
  T.orange,
];
