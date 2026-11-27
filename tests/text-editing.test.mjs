/* Writing on the canvas. The editor is invisible -- it sits directly over the
   drawing with no box -- so the thing that matters is that what you type is
   exactly what lands: same place, every line visible, no jump on commit. */
import { open, alive, check, eq, done, DOC_KEY, shot } from "./lib/harness.mjs";

const empty = {
  title: "text", brief: "", fr: [], nfr: [], notes: [],
  nodes: [], edges: [], texts: [], shapes: [], drawings: [],
};

const { browser, page, errors } = await open({ doc: empty, viewport: { width: 1400, height: 900 } });
const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), DOC_KEY);
const stage = await page.locator(".stage").boundingBox();
const editor = page.locator("textarea.canvas-input");

/* The editor focuses a frame after it appears, so typing before focus lands
   would leak keystrokes to the window (where letters are tool shortcuts). */
async function editorReady() {
  await editor.waitFor({ state: "visible" });
  await page.waitForFunction(() =>
    document.activeElement?.classList.contains("canvas-input")
  );
}

/** Double-click bare canvas at a stage-relative point to start writing. */
async function writeAt(x, y) {
  const px = stage.x + x;
  const py = stage.y + y;
  await page.mouse.click(px, py);
  await page.mouse.click(px, py, { delay: 40 });
  await editorReady();
}

const box = () => editor.boundingBox();

/* ── Double-click anywhere starts writing ──────────── */
await writeAt(660, 560); // clear of the canvas centre, where new components land
check(await editor.isVisible(), "double-clicking bare canvas opens an editor");

/* An editor with no box and nothing typed into it would be invisible, so the
   empty one has to say where it is. */
eq(await editor.getAttribute("placeholder"), "Write…", "an empty editor shows where you are about to type");
check(
  (await editor.boundingBox()).width > 30,
  "the empty editor is wide enough to show that hint",
  `${(await editor.boundingBox()).width}px`
);

/* ── Size, without leaving the sentence ────────────── */
const hud = page.locator(".write-hud");
const shown = () => hud.locator(".write-size").textContent();
check(await hud.isVisible(), "the size control appears with the editor");
eq(await shown(), "18px", "it opens at the design's size");
check((await hud.locator(".write-tag").count()) === 1, "and says the note is following the design");

await page.keyboard.press("Control+Equal");
await page.keyboard.press("Control+Equal");
await page.waitForTimeout(120);
eq(await shown(), "22px", "⌘+ steps the size up");
eq((await read()).texts[0].size, 22, "the step pins the size to this note");

await hud.locator('.btn[title^="Smaller"]').click();
await page.waitForTimeout(120);
eq(await shown(), "20px", "the − button steps it back down");
check(await editor.isVisible(), "pressing a size button does not close the editor");
check(
  await page.evaluate(() => document.activeElement?.classList.contains("canvas-input")),
  "and does not take the keyboard away from the note"
);

await page.keyboard.press("Control+0");
await page.waitForTimeout(120);
eq(await shown(), "18px", "⌘0 hands the note back to the design's size");
eq((await read()).texts[0].size, null, "which clears its own size");
await shot(page, "text-editing-size");

/* ── Typing, including spaces and newlines ─────────── */
const LINES = [
  "The write path spans several tiers",
  "and this note keeps going well past",
  "the width the old fixed box allowed,",
  "line after line after line,",
  "so the first lines must stay visible.",
  "six",
  "seven",
  "eight",
];
await page.keyboard.type(LINES[0]);
const oneLine = await box();

for (const l of LINES.slice(1)) {
  await page.keyboard.press("Enter");
  await page.keyboard.type(l);
}
const grown = await box();

eq((await read()).texts[0].text, LINES.join("\n"), "every line, space and break is stored");
check(grown.height > oneLine.height * 6, "the editor grows tall enough to hold every line",
  `${oneLine.height}px for 1 line -> ${grown.height}px for ${LINES.length}`);
check(grown.width >= oneLine.width - 1, "the editor keeps the width of its longest line",
  `${oneLine.width} -> ${grown.width}`);

/* The whole point: the first line is still on screen, not scrolled away. */
const scrolled = await editor.evaluate((el) => ({ top: el.scrollTop, hidden: el.scrollHeight - el.clientHeight }));
eq(scrolled.top, 0, "the editor has not scrolled the first line out of view");
eq(scrolled.hidden, 0, "no part of the text is hidden behind the editor's edge");
await shot(page, "text-editing-open");

/* ── Committing must not move the text ─────────────── */
const beforeCommit = await box();
const caretColor = await editor.evaluate((el) => getComputedStyle(el).backgroundColor);
eq(caretColor, "rgba(0, 0, 0, 0)", "the editor has no box of its own -- you type onto the canvas");

await page.keyboard.press("Escape");
await page.waitForTimeout(200);
check(!(await editor.isVisible()), "Escape finishes the note");

const svg = await page.locator(".stage svg text").last().boundingBox();
const dx = Math.abs(svg.x - beforeCommit.x);
const dy = Math.abs(svg.y - beforeCommit.y);
check(dx <= 2, "committed text keeps the horizontal position it was typed at", `off by ${dx.toFixed(2)}px`);
check(dy <= 3, "committed text keeps the vertical position it was typed at", `off by ${dy.toFixed(2)}px`);
check(Math.abs(svg.height - beforeCommit.height) <= 6, "committed text keeps its height",
  `editor ${beforeCommit.height.toFixed(1)} vs canvas ${svg.height.toFixed(1)}`);
await shot(page, "text-editing-committed");

/* ── Reopening shows everything, caret at the end ──── */
await page.mouse.click(stage.x + 660 + 20, stage.y + 560 + 4);
await page.mouse.click(stage.x + 660 + 20, stage.y + 560 + 4, { delay: 40 });
await editorReady();
const reopened = await editor.evaluate((el) => ({
  value: el.value,
  caret: el.selectionStart,
  scrollTop: el.scrollTop,
  clipped: el.scrollHeight - el.clientHeight,
}));
eq(reopened.value, LINES.join("\n"), "reopening shows the whole note");
eq(reopened.caret, LINES.join("\n").length, "the caret lands at the end, nothing selected");
eq(reopened.clipped, 0, "the reopened note is fully visible too");
await page.keyboard.press("Escape");

/* ── The text tool writes over components too ──────── */
await page.locator(".panel.left .cell").first().click();
await page.waitForTimeout(150);
const node = (await read()).nodes[0];
// Click the toolbar button rather than the "t" shortcut: focus may still be
// in the palette's search box, where key shortcuts are deliberately ignored.
await page.locator('.topbar .btn.icon[title^="Text"]').click();
await page.mouse.click(stage.x + node.x + node.w / 2, stage.y + node.y + node.h / 2);
await editorReady();
await page.keyboard.type("over a component");
await page.keyboard.press("Escape");
await page.waitForTimeout(150);
check(
  (await read()).texts.some((t) => t.text === "over a component"),
  "the text tool writes on top of a component instead of doing nothing"
);

/* ── Blank lines and indentation survive committing ── */
/* SVG collapses whitespace and drops empty tspans, so a note used to come back
   from editing with its spacing quietly removed. */
const SPACED = ["Cache layer:", "", "    read-through", "    write-behind", "", "double  spaced"];
await writeAt(180, 200);
for (const [i, l] of SPACED.entries()) {
  if (i) await page.keyboard.press("Enter");
  if (l) await page.keyboard.type(l);
}
const typed = SPACED.join("\n");
eq((await read()).texts.at(-1).text, typed, "blank lines and indentation are stored as typed");

const editorH = (await box()).height;
await page.keyboard.press("Escape");
await page.waitForTimeout(200);

const spacedSvg = await page.locator(".stage svg text").last();
const rendered = await spacedSvg.evaluate((el) => ({
  lines: el.querySelectorAll("tspan").length,
  // What the browser will actually paint, per line.
  text: [...el.querySelectorAll("tspan")].map((s) => s.textContent),
  height: el.getBBox().height,
}));
eq(rendered.lines, SPACED.length, "every line is rendered, blank ones included");
check(
  rendered.text[2].startsWith("    "),
  "leading indentation is kept when rendered",
  JSON.stringify(rendered.text[2])
);
check(
  rendered.text[5].includes("  "),
  "a double space between words is kept when rendered",
  JSON.stringify(rendered.text[5])
);
check(
  Math.abs(rendered.height - editorH) <= 8,
  "blank lines still take up their line, so nothing slides up on commit",
  `editor ${editorH.toFixed(1)} vs canvas ${rendered.height.toFixed(1)}`
);
await shot(page, "text-editing-spacing");

/* ── Empty notes are discarded ─────────────────────── */
const n = (await read()).texts.length;
await writeAt(200, 640);
await page.keyboard.press("Escape");
await page.waitForTimeout(150);
eq((await read()).texts.length, n, "an empty note is dropped rather than left unclickable");

check(await alive(page), "app still mounted");
check(errors.length === 0, "no page errors", errors.slice(0, 2).join(" | "));
await done(browser);
