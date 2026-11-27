/* Text size is a property of the design, which every note follows by default.
   A note can still be given its own, which then wins and can be handed back. */
import { open, alive, check, eq, done, DOC_KEY, shot } from "./lib/harness.mjs";

const doc = {
  title: "sizes", brief: "", fr: [], nfr: [], notes: [],
  nodes: [], edges: [], shapes: [], drawings: [],
  texts: [
    { id: "a", x: 160, y: 200, text: "follows the design", color: "#f4f7ff" },
    { id: "b", x: 160, y: 320, text: "also follows", color: "#f4f7ff" },
    { id: "c", x: 160, y: 440, text: "pinned to 30", size: 30, color: "#f4f7ff" },
  ],
};

const { browser, page, errors } = await open({ doc, viewport: { width: 1400, height: 900 } });
const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), DOC_KEY);
const stage = await page.locator(".stage").boundingBox();

/** Rendered font size of a note, by its text. */
const sizeOf = (label) =>
  page.evaluate((t) => {
    const el = [...document.querySelectorAll(".stage svg text")].find((n) => n.textContent.includes(t));
    return el ? Math.round(parseFloat(getComputedStyle(el).fontSize)) : null;
  }, label);

const globalSlider = page.locator(".panel.right .field", { hasText: "Text size" }).locator("input[type=range]");

/* ── The default is the design's size ──────────────── */
eq(await sizeOf("follows the design"), 18, "a note with no size of its own renders at the design size");
eq(await sizeOf("also follows"), 18, "so does the next one");
eq(await sizeOf("pinned to 30"), 30, "a note with its own size keeps it");
check((await read()).fontSize === 18, "the design carries the global size");

/* ── Changing the global moves every note that follows ── */
await globalSlider.fill("28");
await page.waitForTimeout(250);
eq(await sizeOf("follows the design"), 28, "raising the design size moves the notes that follow it");
eq(await sizeOf("also follows"), 28, "every following note moves, not just one");
eq(await sizeOf("pinned to 30"), 30, "the note with its own size is left alone");
eq((await read()).texts[0].size, undefined, "following notes are not given a size behind your back");
await shot(page, "font-size-global");

/* ── A note can be pinned locally, then handed back ── */
await page.mouse.click(stage.x + 170, stage.y + 195);
await page.waitForTimeout(200);
const local = page.locator(".panel.right .field", { hasText: "Size —" });
check(
  (await local.locator(".tag").count()) === 1,
  "a note following the design says so"
);

await local.locator("input[type=range]").fill("40");
await page.waitForTimeout(250);
eq(await sizeOf("follows the design"), 40, "moving the note's own slider pins it");
eq(await sizeOf("also follows"), 28, "pinning one note does not touch the others");
eq((await read()).texts.find((t) => t.id === "a").size, 40, "the override is stored on the note");
check((await local.locator(".tag").count()) === 0, "the note no longer reads as following the design");

const back = page.locator(".panel.right .btn", { hasText: "Follow design size" });
check(await back.isVisible(), "a pinned note offers to follow the design again");
await back.click();
await page.waitForTimeout(250);
eq(await sizeOf("follows the design"), 28, "handing it back returns it to the design size");
eq((await read()).texts.find((t) => t.id === "a").size, null, "the override is cleared");

/* ── New notes follow the design ───────────────────── */
await page.mouse.click(stage.x + 700, stage.y + 620);
await page.mouse.click(stage.x + 700, stage.y + 620, { delay: 40 });
await page.locator("textarea.canvas-input").waitFor({ state: "visible" });
await page.waitForFunction(() => document.activeElement?.classList.contains("canvas-input"));
await page.keyboard.type("brand new");
await page.keyboard.press("Escape");
await page.waitForTimeout(250);
eq(await sizeOf("brand new"), 28, "a brand new note starts at the design size");
eq((await read()).texts.at(-1).size, undefined, "and carries no size of its own");
await shot(page, "font-size-local");

/* ── The setting survives a reload ─────────────────── */
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(300);
eq(await sizeOf("follows the design"), 28, "the design size is remembered across a reload");
eq(await sizeOf("pinned to 30"), 30, "so is a note's own size");

check(await alive(page), "app still mounted");
check(errors.length === 0, "no page errors", errors.slice(0, 2).join(" | "));
await done(browser);
