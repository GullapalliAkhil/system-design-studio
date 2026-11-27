/* Connections between the same two boxes run side by side, so a reply drawn
   back along a request is visible next to it — which is how a design marks
   what happens on success and what happens on failure. And an arrowhead can
   be moved to the other end without redrawing the connection. */
import { open, alive, check, eq, done, DOC_KEY, shot } from "./lib/harness.mjs";

const doc = {
  title: "arrows", brief: "", fr: [], nfr: [], notes: [], fontSize: 18,
  nodes: [
    { id: "n1", type: "users", x: 140, y: 240, w: 132, h: 92, label: "Users", color: "#3d9bff" },
    { id: "n2", type: "apigateway", x: 520, y: 240, w: 132, h: 92, label: "API Gateway", color: "#b388ff" },
    { id: "n3", type: "redis", x: 520, y: 480, w: 132, h: 92, label: "Redis", color: "#ff4365" },
  ],
  edges: [
    { id: "req", from: "n1", to: "n2", label: "request", color: "#98a3c0", dashed: false, directed: true },
    { id: "ok", from: "n2", to: "n1", label: "200 OK", color: "#00f5a0", dashed: false, directed: true },
    { id: "fail", from: "n2", to: "n1", label: "429", color: "#ff4365", dashed: true, directed: true },
    { id: "solo", from: "n2", to: "n3", label: "INCR", color: "#98a3c0", dashed: false, directed: true },
  ],
  texts: [], shapes: [], drawings: [],
};

const { browser, page, errors } = await open({ doc, viewport: { width: 1200, height: 800 } });
const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), DOC_KEY);
const stage = await page.locator(".stage").boundingBox();

/** Where each connection's line actually runs, by its id. */
const tracks = () =>
  page.evaluate(() => {
    const out = {};
    for (const g of document.querySelectorAll(".stage svg g.flow-fade")) {
      const label = g.querySelector("text")?.textContent;
      const line = [...g.querySelectorAll("path")].find((p) => p.getAttribute("stroke") !== "transparent");
      if (!label || !line) continue;
      const b = line.getBBox();
      out[label] = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }
    return out;
  });

/* ── Three connections, three tracks ───────────────── */
const y = await tracks();
// These three run left to right, so their tracks differ in y.
const lanes = ["request", "200 OK", "429"].map((k) => y[k].y);
check(
  new Set(lanes.map((v) => Math.round(v))).size === 3,
  "a request and the two replies to it run on three separate tracks",
  JSON.stringify(y)
);
const spread = Math.max(...lanes) - Math.min(...lanes);
check(spread >= 40, "far enough apart for their labels to clear each other", `${spread.toFixed(0)}px apart`);
await shot(page, "edge-lanes");

/* The one connection that shares with nothing is not pushed off centre: a
   diagram with no replies in it must look exactly as it did. */
const n2 = doc.nodes.find((n) => n.id === "n2");
const n3 = doc.nodes.find((n) => n.id === "n3");
// INCR runs top to bottom between two boxes in the same column, so an offset
// would show up in x.
check(
  Math.abs(y.INCR.x - (n2.x + n2.w / 2)) < 1,
  "a connection sharing with nothing stays on the centre line",
  `${y.INCR.x} vs ${n2.x + n2.w / 2}`
);
void n3;

/* ── The head can be moved to the other end ────────── */
await page.mouse.click(stage.x + n2.x + n2.w / 2, stage.y + 420); // the INCR line
await page.waitForTimeout(200);
const flip = page.locator(".panel.right .btn", { hasText: "Flip direction" });
check(await flip.isVisible(), "a selected connection offers to be pointed the other way");

await flip.click();
await page.waitForTimeout(250);
const flipped = (await read()).edges.find((e) => e.id === "solo");
eq(`${flipped.from}->${flipped.to}`, "n3->n2", "flipping swaps the ends, so the arrowhead moves");

/* The walkthrough reads the diagram, so it has to agree about which way the
   request now goes — a flag that only moved the arrowhead would not. */
await page.locator(".topbar .btn", { hasText: "Flow" }).click();
await page.waitForTimeout(400);
const hops = await page.evaluate(() =>
  [...document.querySelectorAll(".flow-hint, .flowbar")].map((n) => n.textContent).join(" ")
);
check(hops.length > 0, "the walkthrough still runs after a flip", hops.slice(0, 80));

check(await alive(page), "app still mounted");
check(errors.length === 0, "no page errors", errors.slice(0, 2).join(" | "));
await done(browser);
