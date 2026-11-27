/* Telling the walkthrough what order to go in, and splitting it into the run
   where the request succeeds and the run where it does not. */
import { open, alive, check, eq, done, DOC_KEY, shot } from "./lib/harness.mjs";

/* Numbered so the rejection happens where it really would: the gateway
   refuses on step 3, so nothing is ever forwarded to Orders. */
const doc = {
  title: "paths", brief: "", fr: [], nfr: [], notes: [], fontSize: 18,
  nodes: [
    { id: "n1", type: "users", x: 120, y: 280, w: 132, h: 92, label: "Users", color: "#3d9bff" },
    { id: "n2", type: "apigateway", x: 520, y: 280, w: 132, h: 92, label: "API Gateway", color: "#b388ff" },
    { id: "n3", type: "redis", x: 520, y: 560, w: 132, h: 92, label: "Redis", color: "#ff4365" },
    { id: "n4", type: "microservice", x: 920, y: 280, w: 132, h: 92, label: "Orders", color: "#00f5a0" },
  ],
  edges: [
    // Deliberately out of drawing order, so only the numbers can be driving.
    // A long label on a short connection: the case where a number placed a
    // fraction along the line lands underneath its own plate.
    { id: "ok", from: "n2", to: "n1", path: "POST /v1/orders accepted", label: "", color: "#00f5a0", dashed: false, directed: true, step: 5, outcome: "ok" },
    { id: "incr", from: "n2", to: "n3", path: "INCR", label: "", color: "#98a3c0", dashed: false, directed: true, step: 2 },
    { id: "fail", from: "n2", to: "n1", path: "429", label: "", color: "#ff4365", dashed: true, directed: true, step: 3, outcome: "fail" },
    { id: "req", from: "n1", to: "n2", path: "POST /v1/orders", label: "", color: "#98a3c0", dashed: false, directed: true, step: 1 },
    { id: "fwd", from: "n2", to: "n4", path: "forward", label: "", color: "#98a3c0", dashed: false, directed: true, step: 4 },
  ],
  texts: [], shapes: [], drawings: [],
};

const { browser, page, errors } = await open({ doc, viewport: { width: 1400, height: 900 } });

/* ── The numbers are on the diagram ────────────────── */
/* Reading the order should not require pressing play — that is the point of
   numbering it. */
const discs = await page.evaluate(() =>
  [...document.querySelectorAll(".stage svg g.flow-fade text")]
    .map((t) => t.textContent)
    .filter((t) => /^\d+$/.test(t))
    .sort()
);
eq(discs.join(""), "12345", "every numbered connection carries its number on the line");

/* A number hidden behind the label on its own connection is a number that
   is not there. Short connections with long labels are where a numbered
   diagram keeps most of them, so that is the case worth checking: every disc
   has to be clear of every plate, or painted over it. */
const hidden = await page.evaluate(() => {
  const over = [];
  for (const g of document.querySelectorAll(".stage svg g.flow-fade")) {
    const kids = [...g.children];
    const disc = kids.find((n) => n.tagName === "g" && n.querySelector("circle"));
    const plate = kids.find((n) => n.tagName === "rect");
    if (!disc || !plate) continue;
    const d = disc.getBBox();
    const p = plate.getBBox();
    const overlaps =
      d.x < p.x + p.width && d.x + d.width > p.x && d.y < p.y + p.height && d.y + d.height > p.y;
    // Overlapping is survivable as long as the number is painted last.
    if (overlaps && kids.indexOf(disc) < kids.indexOf(plate)) over.push(g.textContent);
  }
  return over;
});
eq(hidden.length, 0, "no number is painted under the label on its own line", JSON.stringify(hidden));
await shot(page, "flow-paths-numbered");

/* ── The run follows the numbers, not the graph ────── */
await page.keyboard.press("f");
await page.waitForSelector(".flowbar");
await page.waitForTimeout(350);

/** Walk the whole run, collecting "from→to" per hop. */
async function walk() {
  const seen = [];
  for (let i = 0; i < 8; i++) {
    const count = (await page.locator(".flow-count").textContent()).trim();
    // Per element: textContent would run "API Gateway" straight into "INCR".
    seen.push(
      await page
        .locator(".flow-path")
        .evaluate((el) => [...el.children].map((c) => c.textContent.trim()).filter(Boolean).join(" "))
    );
    const [at, of_] = count.split("/");
    if (at === of_) break;
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(260);
  }
  return seen;
}

const success = await walk();
eq(
  success.join(" | "),
  "Users → API Gateway POST /v1/orders | API Gateway → Redis INCR | API Gateway → Orders forward | " +
    "API Gateway → Users ✓ POST /v1/orders accepted",
  "the success run goes in the order you numbered, end to end"
);

/* ── The failure run stops where it breaks ─────────── */
await page.locator(".flowbar .segmented button", { hasText: "Failure" }).click();
await page.waitForTimeout(400);
const failure = await walk();
/* Nothing is said on the 429 about how far the request got, so it is taken to
   have reached the component the 429 leaves from — the gateway. */
eq(
  failure.join(" | "),
  "Users → API Gateway POST /v1/orders | API Gateway → Users ✗ 429",
  "the failure run reaches the component that turns the request away, then comes back"
);
check(
  !failure.some((h) => h.includes("Orders")),
  "and never reaches what a rejected request is never forwarded to",
  failure.join(" | ")
);
check(
  !success.some((h) => h.includes("429")),
  "while the success run leaves the failure leg out altogether",
  success.join(" | ")
);
await shot(page, "flow-paths-failure");

/* ── How far it gets is said on the failure leg ────── */
/* Not inferred: "Rate Limiter → Orders" after a 429 from the Rate Limiter has
   to be dropped, while "Gateway → Rate Limiter" before a 429 from the Gateway
   has to be kept — the same shape, opposite answers. */
async function failureReaching(reach) {
  await page.locator('.flowbar .btn[title="Exit flow"]').click();
  await page.evaluate(
    ([k, r]) => {
      const d = JSON.parse(localStorage.getItem(k));
      const bad = d.edges.find((e) => e.id === "fail");
      if (r) bad.reach = r;
      else delete bad.reach;
      localStorage.setItem(k, JSON.stringify(d));
    },
    [DOC_KEY, reach]
  );
  await page.reload({ waitUntil: "networkidle" });
  await page.keyboard.press("f");
  await page.waitForSelector(".flowbar");
  await page.locator(".flowbar .segmented button", { hasText: "Failure" }).click();
  await page.waitForTimeout(400);
  return (await walk()).join(" | ");
}

eq(
  await failureReaching("n3"),
  "Users → API Gateway POST /v1/orders | API Gateway → Redis INCR | API Gateway → Users ✗ 429",
  "saying the request reaches Redis plays the route that far, then turns back"
);
eq(
  await failureReaching("n1"),
  "API Gateway → Users ✗ 429",
  "saying it never leaves the client leaves only the failure leg"
);
eq(
  await failureReaching(null),
  "Users → API Gateway POST /v1/orders | API Gateway → Users ✗ 429",
  "and with nothing said, it reaches the component the failure leg starts from"
);

/* The number on the failure leg must no longer drag the whole design in. */
await page.locator('.flowbar .btn[title="Exit flow"]').click();
await page.evaluate((k) => {
  const d = JSON.parse(localStorage.getItem(k));
  d.edges.find((e) => e.id === "fail").step = 99;
  localStorage.setItem(k, JSON.stringify(d));
}, DOC_KEY);
await page.reload({ waitUntil: "networkidle" });
await page.keyboard.press("f");
await page.waitForSelector(".flowbar");
await page.locator(".flowbar .segmented button", { hasText: "Failure" }).click();
await page.waitForTimeout(400);
eq(
  (await walk()).join(" | "),
  "Users → API Gateway POST /v1/orders | API Gateway → Users ✗ 429",
  "numbering the failure leg last does not make the request travel the whole design first"
);

/* ── Unnumbered connections still get a turn ───────── */
/* Numbering half a diagram must not quietly lose the other half. */
await page.locator('.flowbar .btn[title="Exit flow"]').click();
await page.evaluate((k) => {
  const d = JSON.parse(localStorage.getItem(k));
  for (const e of d.edges) if (e.id === "incr") delete e.step;
  localStorage.setItem(k, JSON.stringify(d));
}, DOC_KEY);
await page.reload({ waitUntil: "networkidle" });
await page.keyboard.press("f");
await page.waitForSelector(".flowbar");
await page.waitForTimeout(350);
const mixed = await walk();
check(
  mixed.some((h) => h.includes("INCR")),
  "a connection with no number still plays, after the numbered ones",
  mixed.join(" | ")
);
eq(mixed[0], "Users → API Gateway POST /v1/orders", "and the numbered ones still lead");

/* ── The number is readable in the panel ───────────── */
/* A field styled by one named input type leaves every other type on the
   browser's own white box — dark text on a dark app, invisible. */
await page.locator('.flowbar .btn[title="Exit flow"]').click();
await page.waitForTimeout(200);
const stage = await page.locator(".stage").boundingBox();
/* Three connections share this pair, so they run on three tracks about the
   centre line at y 326: the reply above it, the 429 on it, the request below. */
await page.mouse.click(stage.x + 340, stage.y + 348);
await page.waitForTimeout(250);
const box = await page
  .locator('.panel.right .field', { hasText: "Flow step" })
  .locator("input")
  .evaluate((el) => {
    const cs = getComputedStyle(el);
    return { value: el.value, color: cs.color, background: cs.backgroundColor };
  });
eq(box.value, "1", "the step field shows the connection's number");
eq(box.background, "rgb(0, 0, 0)", "on the panel's own ground, not a white browser default");
eq(box.color, "rgb(244, 247, 255)", "so the number can actually be read");

check(await alive(page), "app still mounted");
check(errors.length === 0, "no page errors", errors.slice(0, 2).join(" | "));
await done(browser);
