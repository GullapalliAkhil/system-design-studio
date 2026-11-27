/* Zoom-to-fit frames the canvas from contentBounds(), so the bounds have to be
   honest about writing. A note measured as one long string instead of line by
   line reports itself thousands of pixels wide, and Fit pulls back to show a
   great deal of empty canvas with the design in one corner of it. */
import { open, alive, check, done, shot } from "./lib/harness.mjs";

const base = {
  title: "fit", brief: "", fr: [], nfr: [], notes: [],
  fontSize: 18,
  nodes: [
    { id: "n1", type: "users", x: 120, y: 200, w: 132, h: 92, label: "Users", color: "#3d9bff" },
    { id: "n2", type: "loadbalancer", x: 360, y: 200, w: 132, h: 92, label: "Load Balancer", color: "#b388ff" },
    { id: "n3", type: "sqldb", x: 600, y: 200, w: 132, h: 92, label: "SQL Database", color: "#ffd23f" },
  ],
  edges: [
    { id: "e1", from: "n1", to: "n2", label: "", color: "#98a3c0", dashed: false, directed: true },
    { id: "e2", from: "n2", to: "n3", label: "", color: "#98a3c0", dashed: false, directed: true },
  ],
  shapes: [],
  drawings: [],
};

const WORDS = [
  "Rate limiting at the edge",
  "Auth before the load balancer",
  "Read replicas behind the write primary",
  "Horizontal scale on the app tier",
];

/** How much of the stage the drawing covers once Fit has run. */
async function fill(text) {
  const doc = { ...base, texts: [{ id: "t1", x: 140, y: 420, text, color: "#f4f7ff" }] };
  const { browser, page, errors } = await open({ doc, viewport: { width: 1400, height: 900 } });
  await page.locator(".hud .btn", { hasText: "Fit" }).click();
  await page.waitForTimeout(250);
  const got = await page.evaluate(() => {
    const stage = document.querySelector(".stage").getBoundingClientRect();
    const g = document.querySelector(".stage svg g[transform]");
    const drawn = g.getBoundingClientRect();
    // How far Fit zoomed out to take everything in.
    const k = Number(/scale\(([-\d.]+)\)/.exec(g.getAttribute("transform"))[1]);
    return { w: drawn.width / stage.width, h: drawn.height / stage.height, k };
  });
  await shot(page, `fit-${text.includes("\n") ? "wrapped" : "one-line"}`);
  const ok = await alive(page);
  await browser.close();
  return { ...got, ok, errors };
}

/* ── A note written over four lines ────────────────── */
const wrapped = await fill(WORDS.join("\n"));
check(wrapped.ok, "app still mounted");
check(wrapped.errors.length === 0, "no page errors", wrapped.errors.slice(0, 2).join(" | "));
check(
  wrapped.w > 0.55 || wrapped.h > 0.55,
  "Fit fills the stage with the design, not with the empty space beside it",
  `covers ${(wrapped.w * 100).toFixed(0)}% across, ${(wrapped.h * 100).toFixed(0)}% down`
);
check(wrapped.w <= 1.01 && wrapped.h <= 1.01, "and keeps all of it on screen",
  `${(wrapped.w * 100).toFixed(0)}% x ${(wrapped.h * 100).toFixed(0)}%`);

/* ── The same words on one line ────────────────────── */
/* Genuinely wider, so Fit may pull back — but the four-line version must not
   be framed as though it were this one. */
/* Fit always ends up filling the stage, so coverage cannot tell the two
   apart — the zoom it settles at can. The one-line note really is four times
   as wide, so it has to be framed from further back. */
const oneLine = await fill(WORDS.join(" "));
check(
  wrapped.k > oneLine.k * 1.5,
  "the four-line note is framed far closer than the same words on one line",
  `${oneLine.k.toFixed(2)}x on one line -> ${wrapped.k.toFixed(2)}x over four`
);

await done({ close: async () => {} });
