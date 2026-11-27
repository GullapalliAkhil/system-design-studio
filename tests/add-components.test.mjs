/* Adding lots of components. They used to be staggered by (count % 6) * 20, so
   the seventh landed exactly on the first and everything piled up. Each one
   should get its own spot, in the space you can actually see, and Fit should
   bring the whole diagram back on screen. */
import { open, alive, check, eq, done, DOC_KEY, shot } from "./lib/harness.mjs";

const empty = {
  title: "adding", brief: "", fr: [], nfr: [], notes: [],
  nodes: [], edges: [], texts: [], shapes: [], drawings: [],
};

const { browser, page, errors } = await open({ doc: empty, viewport: { width: 1400, height: 900 } });
const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), DOC_KEY);

const N = 18;
const cells = page.locator(".panel.left .cell");
for (let i = 0; i < N; i++) {
  await cells.nth(i % (await cells.count())).click();
  await page.waitForTimeout(60);
}

const { nodes } = await read();
eq(nodes.length, N, `all ${N} components were added`);

/* ── None of them land on top of each other ────────── */
const overlaps = [];
for (let i = 0; i < nodes.length; i++) {
  for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i];
    const b = nodes[j];
    if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) {
      overlaps.push(`${a.label}@${a.x},${a.y} over ${b.label}@${b.x},${b.y}`);
    }
  }
}
check(!overlaps.length, `no two of the ${N} components overlap`, overlaps.slice(0, 3).join("; "));

const spots = new Set(nodes.map((n) => `${n.x},${n.y}`));
eq(spots.size, N, "every component got its own position");

/* ── They land where you can see them ──────────────── */
const stage = await page.locator(".stage").boundingBox();
const offscreen = nodes.filter(
  (n) => n.x < 0 || n.y < 0 || n.x + n.w > stage.width || n.y + n.h > stage.height
);
check(
  offscreen.length === 0,
  "every component lands inside the visible canvas",
  offscreen.map((n) => `${n.label}@${n.x},${n.y}`).slice(0, 3).join("; ")
);
await shot(page, "add-components");

/* ── Fit brings everything into view ───────────────── */
// Push the view somewhere unhelpful first.
await page.mouse.move(stage.x + 400, stage.y + 400);
await page.mouse.down();
await page.mouse.move(stage.x + 40, stage.y + 60, { steps: 8 });
await page.mouse.up();
await page.locator(".hud .btn", { hasText: "Fit" }).click();
await page.waitForTimeout(300);

const onScreen = await page.evaluate(() => {
  const svg = document.querySelector(".stage svg");
  const r = svg.getBoundingClientRect();
  return [...svg.querySelectorAll('g rect[rx="12"]')].every((el) => {
    const b = el.getBoundingClientRect();
    return b.left >= r.left - 1 && b.right <= r.right + 1 && b.top >= r.top - 1 && b.bottom <= r.bottom + 1;
  });
});
check(onScreen, "Fit brings every component onto the screen at once");

check(await alive(page), "app still mounted");
check(errors.length === 0, "no page errors", errors.slice(0, 2).join(" | "));
await done(browser);
