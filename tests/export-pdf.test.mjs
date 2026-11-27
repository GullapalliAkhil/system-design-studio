/* Exporting the design to paper. There is no server, so the browser's print
   pipeline is the export: a sheet that exists only while printing, a stylesheet
   that hides the app, and vector output whose text is still text. */
import { readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { open, alive, check, eq, done, DOC_KEY, shot } from "./lib/harness.mjs";

const doc = {
  title: "Design Twitter",
  brief: "200M DAU, read-heavy at 100:1.",
  fontSize: 18,
  fr: [
    { id: "f1", text: "Post a tweet", done: true },
    { id: "f2", text: "Home timeline", done: false },
  ],
  nfr: [{ id: "x1", text: "p99 latency < 200ms", done: true }],
  nodes: [
    { id: "n1", type: "users", x: 80, y: 260, w: 132, h: 92, label: "Users", color: "#3d9bff" },
    { id: "n2", type: "apigateway", x: 320, y: 260, w: 132, h: 92, label: "API Gateway", color: "#b388ff" },
    { id: "n3", type: "sqldb", x: 620, y: 260, w: 132, h: 92, label: "PostgreSQL", color: "#ffd23f" },
  ],
  edges: [
    { id: "e1", from: "n1", to: "n2", label: "HTTPS", color: "#98a3c0", dashed: false, directed: true },
    { id: "e2", from: "n2", to: "n3", label: "", color: "#98a3c0", dashed: false, directed: true },
  ],
  texts: [
    // Loose commentary, well clear of anything drawn.
    { id: "t1", x: 300, y: 620, text: "Fan-out on write", color: "#f4f7ff" },
    // Written just under the empty circle: that is how the circle is named.
    { id: "t2", x: 940, y: 560, text: "Region A", color: "#f4f7ff" },
  ],
  shapes: [
    { id: "s1", kind: "rect", x: 280, y: 220, w: 520, h: 180, color: "#3d9bff", dashed: true, label: "Services" },
    { id: "s2", kind: "ellipse", x: 900, y: 380, w: 200, h: 140, color: "#00e5ff", dashed: true, label: "" },
  ],
  drawings: [],
  notes: [],
};

const { browser, page, errors } = await open({ doc, viewport: { width: 1400, height: 900 } });
const sheet = page.locator(".sheet");

/* ── The sheet costs nothing until you print ───────── */
eq(await sheet.count(), 0, "the sheet is not in the DOM while you are just drawing");

/* ── Printing — however it is started — builds it ──── */
/* The toolbar button and the browser's own ⌘P both land on beforeprint, which
   is where the sheet gets mounted. */
await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
await sheet.waitFor({ state: "attached" });
eq(await sheet.count(), 1, "starting a print builds the sheet");

await page.emulateMedia({ media: "print" });

const shown = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).display, sel);
eq(await shown(".topbar"), "none", "the toolbar is not printed");
eq(await shown(".stage"), "none", "the live canvas is not printed");
eq(await shown(".panel.left"), "none", "neither panel is printed");

/* With the palette folded away, its handle is the one piece of chrome that
   is not inside a panel — and it was printing on the page. */
await page.emulateMedia({ media: "screen" });
await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
await page.locator('.panel.left .btn[title^="Hide"]').click();
await page.waitForTimeout(200);
await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
await page.locator(".sheet").waitFor({ state: "attached" });
await page.emulateMedia({ media: "print" });
eq(await shown(".panel-handle"), "none", "nor the handle the folded-away palette leaves behind");
await page.emulateMedia({ media: "screen" });
await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
await page.locator(".panel-handle").click();
await page.waitForTimeout(200);
await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
await page.locator(".sheet").waitFor({ state: "attached" });
await page.emulateMedia({ media: "print" });
eq(await shown(".sheet"), "block", "the sheet is what goes on the page");

/* ── Everything in the document reaches the page ───── */
const seen = await page.evaluate(() => ({
  title: document.querySelector(".sheet h1").textContent,
  sections: [...document.querySelectorAll(".sheet h2")].map((h) => h.textContent),
  brief: document.querySelector(".sheet-brief")?.textContent,
  checks: [...document.querySelectorAll(".sheet-checks li")].map((l) => l.textContent),
  notes: [...document.querySelectorAll(".sheet-notes li")].map((l) => l.textContent),
  components: [...document.querySelectorAll(".sheet-list li b")].map((l) => l.textContent),
  steps: [...document.querySelectorAll(".sheet-steps li")].map((l) => l.textContent.trim()),
  labels: [...document.querySelectorAll(".sheet .diagram text")].map((t) => t.textContent),
  viewBox: document.querySelector(".sheet .diagram").getAttribute("viewBox"),
}));

eq(seen.title, "Design Twitter", "the design's title heads the page");
/* The order is the order a design is read in: what it has to do, then what it
   has to hold up to, then the picture, then what was written around it. */
eq(
  seen.sections.join(" · "),
  "Brief · Functional Requirements · Non-Functional Requirements · Diagram · Notes · " +
    "Components · Request Walkthrough",
  "the sections are printed in order, each under its own heading"
);
check(seen.brief.includes("200M DAU"), "the brief is printed as written");
eq(
  seen.notes.join(" | "),
  "Fan-out on write",
  "writing on the canvas is printed as text, not only as a picture"
);
check(seen.checks.some((t) => t.includes("☑") && t.includes("Post a tweet")), "a done requirement prints as ticked");
check(seen.checks.some((t) => t.includes("☐") && t.includes("Home timeline")), "an open one prints as an empty box");
eq(seen.components.join(", "), "Users, API Gateway, PostgreSQL", "every component is inventoried");
eq(seen.steps[0], "Users → API Gateway (HTTPS)", "the walkthrough prints as numbered hops");
eq(seen.steps.length, 2, "one step per connection");

/* ── The diagram is the whole diagram, not the view ── */
/* It is drawn from the document's own bounds, so what is printed does not
   depend on where the canvas happened to be panned to. */
const [vx, vy, vw, vh] = seen.viewBox.split(" ").map(Number);
// The leftmost node starts at x 80, the group box spans 280..800, y 220..400.
check(
  vx <= 80 && vy <= 220 && vx + vw >= 800 && vy + vh >= 400,
  "the printed diagram covers every drawn thing, whatever the canvas was showing",
  `viewBox ${seen.viewBox}`
);
for (const label of ["Users", "API Gateway", "PostgreSQL", "Services", "HTTPS"]) {
  check(seen.labels.includes(label), `"${label}" is on the page`);
}

/* Writing is printed exactly once. Loose commentary is lifted out of the
   picture and set as text; a caption stays with the shape it names, because
   an empty circle with its name taken away is just an empty circle. */
check(
  !seen.labels.some((l) => l.startsWith("Fan-out on write")),
  "loose writing is not repeated inside the figure once it has its own section",
  JSON.stringify(seen.labels)
);
check(seen.labels.includes("Region A"), "but the caption under the empty circle stays in the figure");
check(
  !seen.notes.includes("Region A"),
  "and is not also set as text below",
  JSON.stringify(seen.notes)
);

/* ── Cropped to what is drawn, not to a guess ──────── */
/* The figure is framed on its own content. Anything it is framed on but does
   not draw is empty space on the page, and the diagram shrinks to make room
   for it. */
const fits = () =>
  page.evaluate(() => {
    const root = document.querySelector(".sheet .diagram");
    const [, , vw, vh] = root.getAttribute("viewBox").split(" ").map(Number);
    // Everything actually painted, in the diagram's own coordinates. The
    // backdrop spans the viewBox by definition, and icons live in their own
    // nested coordinate system, so neither can measure the content.
    const parts = [...root.querySelectorAll("rect, ellipse, path, text")].filter(
      (e) => !e.classList.contains("paper") && e.parentElement.closest("svg") === root
    );
    const box = parts.reduce(
      (acc, e) => {
        const b = e.getBBox();
        return {
          x0: Math.min(acc.x0, b.x),
          y0: Math.min(acc.y0, b.y),
          x1: Math.max(acc.x1, b.x + b.width),
          y1: Math.max(acc.y1, b.y + b.height),
        };
      },
      { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
    );
    return { vw, vh, drawnW: box.x1 - box.x0, drawnH: box.y1 - box.y0 };
  });

const one = await fits();
// 48px of padding each side, plus slack for the character-width estimate.
check(
  one.vw - one.drawnW <= 2 * 48 + 80,
  "the page is cropped to what is drawn, not to an estimate of it",
  `viewBox ${one.vw.toFixed(0)} wide around ${one.drawnW.toFixed(0)} of drawing`
);

/* Since the notes are printed as text, they must not be framed for either:
   a long one somewhere off to the side would otherwise push the boxes into a
   corner of an otherwise empty figure. */
await page.emulateMedia({ media: "screen" });
await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
await page.evaluate(
  ([k, text]) => {
    const d = JSON.parse(localStorage.getItem(k));
    d.texts[0].text = text;
    // Far below and to the right of everything drawn.
    d.texts[0].x = 1400;
    d.texts[0].y = 1600;
    localStorage.setItem(k, JSON.stringify(d));
  },
  [DOC_KEY, "Fan-out on write\nexcept for celebrities\nwhose followers are read\nout of the timeline cache"]
);
await page.reload({ waitUntil: "networkidle" });
await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
await page.locator(".sheet .diagram").waitFor({ state: "attached" });
await page.emulateMedia({ media: "print" });

const many = await fits();
eq(
  `${many.vw.toFixed(1)}x${many.vh.toFixed(1)}`,
  `${one.vw.toFixed(1)}x${one.vh.toFixed(1)}`,
  "a note moved far off the diagram does not change the figure at all"
);
check(
  (await page.locator(".sheet-notes li").count()) === 1,
  "it is still printed — under Notes, where it now lives"
);
await shot(page, "export-notes-apart");

/* Paper is white: the canvas palette would print as a black rectangle. */
const ground = await page.evaluate(() => {
  const r = document.querySelector(".sheet .diagram rect");
  return { fill: r.getAttribute("fill"), body: getComputedStyle(document.body).backgroundColor };
});
eq(ground.fill, "#ffffff", "the diagram is printed on white, not on the canvas's black");
eq(ground.body, "rgb(255, 255, 255)", "and so is the page around it");

/* Everything on the canvas is light on black; on paper it has to become ink. */
const inked = await page.evaluate(() => {
  const label = [...document.querySelectorAll(".sheet .diagram text")].find((n) => n.textContent === "Users");
  return { label: label.getAttribute("fill"), note: getComputedStyle(document.querySelector(".sheet-notes li")).color };
});
check(inked.label !== "#f4f7ff", "a white label is re-inked rather than printed invisibly", inked.label);
eq(inked.note, "rgb(20, 22, 29)", "and the notes print as ink too");
await shot(page, "export-sheet");

/* ── The file is named after the design ────────────── */
/* The browser takes the saved file's name, and the running header, from the
   page title. Left alone it would name every export after the app. */
eq(await page.title(), "Design Twitter", "the page is titled after the design while it prints");

/* ── A long note flows instead of stranding a heading ── */
/* `break-inside: avoid` on a section taller than a page cannot be honoured:
   the browser starts it on a fresh page, and if the heading fits where the
   body does not, the heading gets a sheet to itself. */
await page.emulateMedia({ media: "screen" });
await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
eq(await page.title(), "System Design Studio", "and is handed its own name back afterwards");

await page.evaluate(
  ([k, long]) => {
    const d = JSON.parse(localStorage.getItem(k));
    d.texts[0].text = long;
    localStorage.setItem(k, JSON.stringify(d));
  },
  [DOC_KEY, Array.from({ length: 120 }, (_, i) => `Line ${i + 1} of a walkthrough written beside the diagram`).join("\n")]
);
await page.reload({ waitUntil: "networkidle" });
await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
await page.locator(".sheet-notes li").waitFor({ state: "attached" });
await page.emulateMedia({ media: "print" });

const spread = await page.evaluate(() => {
  const h = [...document.querySelectorAll(".sheet h2")].find((n) => n.textContent === "Notes");
  const li = document.querySelector(".sheet-notes li");
  return { heading: h.getBoundingClientRect().bottom, noteTop: li.getBoundingClientRect().top, noteH: li.getBoundingClientRect().height };
});
check(spread.noteH > 1200, "the note under test really is longer than a page", `${spread.noteH.toFixed(0)}px`);
check(
  spread.noteTop - spread.heading < 40,
  "a note longer than a page starts under its heading rather than on the next sheet",
  `${(spread.noteTop - spread.heading).toFixed(0)}px below it`
);
await shot(page, "export-long-note");

/* ── It really does produce a PDF ──────────────────── */
const file = join(tmpdir(), `sysdesign-export-${process.pid}.pdf`);
await page.pdf({ path: file, format: "A4", printBackground: true, margin: { top: "14mm", bottom: "14mm", left: "14mm", right: "14mm" } });
const pdf = await readFile(file);
check(pdf.subarray(0, 5).toString() === "%PDF-", "the browser writes a PDF");
check(pdf.length > 20000, "with the diagram in it", `${(pdf.length / 1024).toFixed(0)}kB`);
check(
  /\/Type\s*\/Page[^s]/.test(pdf.toString("latin1")),
  "that a reader can page through"
);
await unlink(file);

/* ── And is gone again afterwards ──────────────────── */
await page.emulateMedia({ media: "screen" });
await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
await page.waitForTimeout(150);
eq(await sheet.count(), 0, "the sheet is taken back down when the print finishes");

check(await alive(page), "app still mounted");
check(errors.length === 0, "no page errors", errors.slice(0, 2).join(" | "));
await done(browser);
