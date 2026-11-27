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
await page.locator('.flowbar .btn[title="Exit flow"]').click();
await page.waitForTimeout(200);

/* ── Marking a connection success or failure ───────── */
/* The one piece of structure worth more than a label: the app can be told
   which leg is the failure path, and then say so everywhere. */
await page.mouse.click(stage.x + 340, stage.y + 286); // the "ok" reply
await page.waitForTimeout(200);
const outcome = page.locator(".panel.right .field", { hasText: "Outcome" });
check(await outcome.isVisible(), "a connection can be marked");

await outcome.locator("button", { hasText: "Success" }).click();
await page.waitForTimeout(250);
const okEdge = (await read()).edges.find((e) => e.id === "ok");
eq(okEdge.outcome, "ok", "marking stores the outcome on the connection");
eq(okEdge.color, "#00f5a0", "a connection still in its drawn grey takes the conventional colour");

await page.mouse.click(stage.x + 340, stage.y + 308); // the "fail" reply
await page.waitForTimeout(200);
await outcome.locator("button", { hasText: "Failure" }).click();
await page.waitForTimeout(250);
eq((await read()).edges.find((e) => e.id === "fail").outcome, "fail", "and the other one as the failure path");
check(
  (await read()).edges.find((e) => e.id === "fail").color === "#ff4365",
  "which keeps the red it was already given",
  (await read()).edges.find((e) => e.id === "fail").color
);

const plates = await page.evaluate(() =>
  [...document.querySelectorAll(".stage svg g.flow-fade text")].map((t) => t.textContent)
);
check(plates.includes("✓ 200 OK"), "the mark is drawn on the line with its label", JSON.stringify(plates));
check(plates.includes("✗ 429"), "both marks are");

/* ── A path and a payload on the connection ────────── */
/* The label says what the line is; the path says which call it is, and the
   schema is what would never fit on the drawing. */
await page.mouse.click(stage.x + 340, stage.y + 264); // the request
await page.waitForTimeout(200);
await page.locator('.panel.right .field', { hasText: "API path" }).locator("input").fill("POST /v1/orders");
await page.locator('.panel.right .field', { hasText: "Schema" }).locator("textarea").fill('{ "sku": "A-1" }');
await page.waitForTimeout(250);
const withPath = (await read()).edges.find((e) => e.id === "req");
eq(withPath.path, "POST /v1/orders", "the path is stored on the connection");
eq(withPath.schema, '{ "sku": "A-1" }', "so is the payload");

const drawn = await page.evaluate(() =>
  [...document.querySelectorAll(".stage svg g.flow-fade text")].map((t) => t.textContent)
);
check(drawn.includes("POST /v1/orders"), "the path is drawn on the line in place of the label", JSON.stringify(drawn));
check(
  !drawn.some((t) => t.includes('"sku"')),
  "the payload is not — it would swamp the drawing",
  JSON.stringify(drawn)
);

/* ── And is readable while the request is on it ────── */
/* Clear the selection first: a selected connection is accent because that is
   the app talking, which would mask what the run does to its colour. Clicking
   bare canvas rather than pressing Escape — the keyboard belongs to the
   schema box until something else takes it. */
await page.mouse.click(stage.x + 900, stage.y + 640);
await page.waitForTimeout(250);
await page.locator(".topbar .btn", { hasText: "Flow" }).click();
await page.waitForTimeout(400);

/** Every hop of the current run, once each — the last one stops advancing. */
async function walk() {
  const seen = [];
  for (let i = 0; i < 8; i++) {
    seen.push((await page.locator(".flowbar").textContent()).replace(/\s+/g, " "));
    const [at, of_] = (await page.locator(".flow-count").textContent()).trim().split("/");
    if (at === of_) break;
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(320);
  }
  return seen;
}

const success = await walk();
check(
  success.some((s) => s.includes("✓ 200 OK")),
  "the walkthrough says which leg it is crossing and how that one ends",
  success.join(" | ").slice(0, 160)
);
check(
  !success.some((s) => s.includes("✗ 429")),
  "the success run leaves the failure leg out",
  success.join(" | ").slice(0, 160)
);
check(
  success.some((s) => s.includes('{ "sku": "A-1" }')),
  "and shows the payload carried on the hop that has one",
  success.join(" | ").slice(0, 160)
);
check(
  success.filter((s) => s.includes('{ "sku"')).length === 1,
  "only on that hop",
  `${success.filter((s) => s.includes('{ "sku"')).length} of ${success.length} hops`
);

await page.locator(".flowbar .segmented button", { hasText: "Failure" }).click();
await page.waitForTimeout(400);
const failed = await walk();
check(
  failed.some((s) => s.includes("✗ 429")),
  "and the failure run is where the rejection shows up",
  failed.join(" | ").slice(0, 160)
);
await page.locator(".flowbar .segmented button", { hasText: "Success" }).click();
await page.waitForTimeout(400);

/* A connection keeps its own colour through a run — repainting the route
   accent threw away the success/failure coding exactly when it is wanted. */
const painted = await page.evaluate(() => {
  const out = {};
  for (const g of document.querySelectorAll(".stage svg g.flow-fade")) {
    const label = g.querySelector("text")?.textContent;
    const line = [...g.querySelectorAll("path")].find((p) => p.getAttribute("stroke") !== "transparent");
    if (label && line) out[label] = line.getAttribute("stroke");
  }
  return out;
});
eq(painted["✓ 200 OK"], "#00f5a0", "the success leg is still green after the request has crossed it");
eq(painted["✗ 429"], "#ff4365", "and the failure leg is still red");

check(await alive(page), "app still mounted");
check(errors.length === 0, "no page errors", errors.slice(0, 2).join(" | "));
await done(browser);
