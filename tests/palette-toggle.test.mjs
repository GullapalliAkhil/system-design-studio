/* The components panel folds away when the canvas needs the room. */
import { open, alive, check, eq, done, fixture, shot } from "./lib/harness.mjs";

const { browser, page, errors } = await open({ doc: fixture(), viewport: { width: 1280, height: 820 } });

const stageWidth = async () => (await page.locator(".stage").boundingBox()).width;
const open_ = await stageWidth();

/* ── Closing gives the room to the canvas ──────────── */
await page.locator('.panel.left .btn[title^="Hide"]').click();
await page.waitForTimeout(250);
const closed = await stageWidth();
check(closed > open_ + 200, "closing the panel widens the canvas by its whole column", `${open_} -> ${closed}`);
eq(await page.locator(".panel.left").count(), 0, "and the panel itself is gone, not just narrow");
eq(await page.locator(".panel-handle").count(), 1, "leaving a handle to bring it back");
await shot(page, "palette-closed");

/* The canvas has to still work out there — the handle sits over it. */
await page.mouse.click((await page.locator(".stage").boundingBox()).x + 500, 400);
check(await alive(page), "the canvas still takes clicks where the panel used to be");

/* ── And comes back ────────────────────────────────── */
await page.locator(".panel-handle").click();
await page.waitForTimeout(250);
eq(await page.locator(".panel.left").count(), 1, "the handle opens it again");
eq(Math.round(await stageWidth()), Math.round(open_), "and the canvas gives the column back");

/* ── ⌥1 does the same without the mouse ────────────── */
await page.locator(".stage").click({ position: { x: 400, y: 300 } });
await page.keyboard.press("Alt+Digit1");
await page.waitForTimeout(250);
eq(await page.locator(".panel.left").count(), 0, "⌥1 closes it");
await page.keyboard.press("Alt+Digit1");
await page.waitForTimeout(250);
eq(await page.locator(".panel.left").count(), 1, "and ⌥1 opens it");

/* Typing a 1 into the search box must not fold the panel away. */
await page.locator(".panel.left .search").fill("redis1");
await page.waitForTimeout(150);
eq(await page.locator(".panel.left").count(), 1, "typing in the search box leaves the panel alone");

check(await alive(page), "app still mounted");
check(errors.length === 0, "no page errors", errors.slice(0, 2).join(" | "));
await done(browser);
