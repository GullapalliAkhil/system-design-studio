/* The diagram as a whole: how big its own writing is, and moving all of it. */
import { open, alive, check, eq, done, DOC_KEY, shot } from "./lib/harness.mjs";

const doc = {
  title: "whole", brief: "", fr: [], nfr: [], notes: [], fontSize: 18,
  nodes: [
    { id: "n1", type: "users", x: 160, y: 240, w: 132, h: 92, label: "Users", color: "#3d9bff" },
    { id: "n2", type: "apigateway", x: 520, y: 240, w: 132, h: 92, label: "Gateway", color: "#b388ff" },
  ],
  edges: [
    { id: "e1", from: "n1", to: "n2", path: "POST /orders", label: "", color: "#98a3c0", dashed: false, directed: true, step: 1 },
  ],
  texts: [{ id: "t1", x: 200, y: 520, text: "fan-out on write", color: "#f4f7ff" }],
  shapes: [{ id: "s1", kind: "rect", x: 480, y: 200, w: 220, h: 180, color: "#00f5a0", dashed: true, label: "Edge" }],
  drawings: [{ id: "d1", points: [[200, 600], [240, 610], [280, 600]], color: "#ff5fb0", width: 3 }],
};

const { browser, page, errors } = await open({ doc, viewport: { width: 1400, height: 900 } });
const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), DOC_KEY);
const stage = await page.locator(".stage").boundingBox();

/** Font size of each piece of the diagram's own writing, by what it says. */
const written = () =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll(".stage svg g.flow-fade text")].map((t) => [
        t.textContent,
        Math.round(parseFloat(getComputedStyle(t).fontSize) * 10) / 10,
      ])
    )
  );

/* ── Label size scales the drawing's own writing ───── */
const before = await written();
eq(before.Users, 11, "a component's name starts at 11px");
eq(before["POST /orders"], 11, "so does a connection's label");
eq(before["1"], 10, "and the step number at 10px");
eq(before.Edge, 12, "a group box's name at 12px");

const slider = page.locator(".panel.right .field", { hasText: "Label size" }).locator("input[type=range]");
await slider.fill("180");
await page.waitForTimeout(250);
const after = await written();
eq(after.Users, 19.8, "the slider scales component names");
eq(after["POST /orders"], 19.8, "and connection labels with them");
eq(after["1"], 18, "and the step numbers");
eq(after.Edge, 21.6, "and the group box names");
eq((await read()).labelScale, 1.8, "the design remembers the scale");
await shot(page, "whole-diagram-labels");

/* The notes are a separate setting and must not move with it. */
const noteSize = await page.evaluate(() => {
  const t = [...document.querySelectorAll(".stage svg text")].find((n) => n.textContent === "fan-out on write");
  return Math.round(parseFloat(getComputedStyle(t).fontSize));
});
eq(noteSize, 18, "notes keep their own size — that slider is the other one");

/* ── It survives a reload, and reaches the PDF ─────── */
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(250);
eq((await written()).Users, 19.8, "the scale is remembered across a reload");

await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
await page.locator(".sheet").waitFor({ state: "attached" });
const printed = await page.evaluate(() => {
  const t = [...document.querySelectorAll(".sheet .diagram text")].find((n) => n.textContent === "Users");
  return Math.round(parseFloat(t.getAttribute("font-size")) * 10) / 10;
});
eq(printed, 19.8, "and the printed diagram is written at the same size");
await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

/* ── The whole drawing moves together ──────────────── */
/* Panning moves what you look through; this moves what you look at. */
const start = await read();
// Inside the stage and clear of everything drawn: the boxes stop at x 700,
// the freehand stroke at y 610.
await page.keyboard.down("Shift");
await page.mouse.move(stage.x + 760, stage.y + 680);
await page.mouse.down();
await page.mouse.move(stage.x + 790, stage.y + 720, { steps: 6 });
await page.mouse.move(stage.x + 820, stage.y + 760, { steps: 6 });
await page.mouse.up();
await page.keyboard.up("Shift");
await page.waitForTimeout(250);

const moved = await read();
const by = (kind, id) => {
  const a = start[kind].find((x) => x.id === id);
  const b = moved[kind].find((x) => x.id === id);
  return `${b.x - a.x},${b.y - a.y}`;
};
eq(by("nodes", "n1"), "60,80", "a component moves by the drag");
eq(by("nodes", "n2"), "60,80", "every component by the same amount");
eq(by("shapes", "s1"), "60,80", "group boxes come too");
eq(by("texts", "t1"), "60,80", "and the notes");
eq(
  `${moved.drawings[0].points[0][0] - start.drawings[0].points[0][0]},${
    moved.drawings[0].points[0][1] - start.drawings[0].points[0][1]
  }`,
  "60,80",
  "and anything drawn freehand"
);

/* The view must not have moved as well, or the drawing would appear to leap
   twice as far as the pointer went. */
const zoom = await page.locator(".zoom-label").textContent();
eq(zoom.trim(), "100%", "the view is left alone");

/* ── One undo puts all of it back ──────────────────── */
await page.keyboard.press("Control+z");
await page.waitForTimeout(250);
const back = await read();
eq(
  `${back.nodes[0].x},${back.nodes[0].y}|${back.texts[0].x},${back.texts[0].y}`,
  `${start.nodes[0].x},${start.nodes[0].y}|${start.texts[0].x},${start.texts[0].y}`,
  "one undo rewinds the whole move, not one item at a time"
);

check(await alive(page), "app still mounted");
check(errors.length === 0, "no page errors", errors.slice(0, 2).join(" | "));
await done(browser);
