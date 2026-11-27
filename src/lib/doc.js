import { useCallback, useRef, useState } from "react";
import { clamp, uid } from "./geometry.js";

export const STORAGE_KEY = "sysdesign-studio:doc:v1";
const HISTORY_LIMIT = 80;

/* Text size is a property of the design, not of each note: set it once and
   every note follows. A note may still be given its own, which then wins. */
export const DEFAULT_FONT_SIZE = 18;
export const MIN_FONT_SIZE = 10;
export const MAX_FONT_SIZE = 48;
/* What one press of ⌘+ / ⌘− moves by. Two points is small enough to tune a
   heading against the text under it, large enough to be worth a keystroke. */
export const FONT_STEP = 2;

/** What a note actually renders at: its own size if it has one, else the design's. */
export const textSize = (t, doc) => t?.size ?? doc?.fontSize ?? DEFAULT_FONT_SIZE;

/* Everything the drawing writes for itself — component names, connection
   labels, step numbers — scales together, separately from the notes. Zoomed
   out to fit a whole design, the labels are what stops being readable first,
   and they are the part you cannot simply retype larger. */
export const DEFAULT_LABEL_SCALE = 1;
export const MIN_LABEL_SCALE = 0.75;
export const MAX_LABEL_SCALE = 2;

/** The multiplier the diagram's own labels render at. */
export const labelScale = (doc) =>
  clamp(Number(doc?.labelScale) || DEFAULT_LABEL_SCALE, MIN_LABEL_SCALE, MAX_LABEL_SCALE);

/**
 * What a connection is marked as, when it is marked at all.
 *
 * The one piece of structure worth adding to an edge beyond its label: a
 * label can say "429" but only the app can be told that this leg is the
 * failure path, and once it knows, the canvas, the walkthrough and the
 * printed sheet can all say so. Anything finer — method, path, status,
 * headers — is what the label is for.
 */
export const OUTCOMES = [
  { id: "ok", mark: "✓", name: "Success" },
  { id: "fail", mark: "✗", name: "Failure" },
];

export const OUTCOME_MARK = Object.fromEntries(OUTCOMES.map((o) => [o.id, o.mark]));

export function emptyDoc() {
  return {
    title: "",
    brief: "",
    fontSize: DEFAULT_FONT_SIZE,
    labelScale: DEFAULT_LABEL_SCALE,
    fr: [],
    nfr: [],
    nodes: [],
    edges: [],
    texts: [],
    shapes: [],
    drawings: [],
    notes: [],
  };
}

export const task = (text, done = false) => ({ id: uid("t"), text, done });

/** Tolerates docs written by older versions / hand-edited JSON. */
export function normalizeDoc(raw) {
  const base = emptyDoc();
  if (!raw || typeof raw !== "object") return base;
  const asTasks = (list) =>
    Array.isArray(list)
      ? list.map((x) => (typeof x === "string" ? task(x) : { id: x.id || uid("t"), text: String(x.text ?? ""), done: !!x.done }))
      : [];
  return {
    ...base,
    ...raw,
    title: String(raw.title ?? ""),
    brief: String(raw.brief ?? ""),
    fontSize: Number.isFinite(raw.fontSize)
      ? clamp(raw.fontSize, MIN_FONT_SIZE, MAX_FONT_SIZE)
      : DEFAULT_FONT_SIZE,
    labelScale: Number.isFinite(raw.labelScale)
      ? clamp(raw.labelScale, MIN_LABEL_SCALE, MAX_LABEL_SCALE)
      : DEFAULT_LABEL_SCALE,
    fr: asTasks(raw.fr),
    nfr: asTasks(raw.nfr),
    nodes: Array.isArray(raw.nodes) ? raw.nodes : [],
    edges: Array.isArray(raw.edges) ? raw.edges : [],
    texts: Array.isArray(raw.texts) ? raw.texts : [],
    shapes: Array.isArray(raw.shapes) ? raw.shapes : [],
    drawings: Array.isArray(raw.drawings) ? raw.drawings : [],
    notes: Array.isArray(raw.notes) ? raw.notes : [],
  };
}

export function loadDoc() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeDoc(JSON.parse(raw)) : emptyDoc();
  } catch {
    return emptyDoc();
  }
}

export function saveDoc(doc) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  } catch {
    /* quota or private mode — autosave is best-effort */
  }
}

/**
 * Document state with undo/redo.
 *
 * `snapshot()` records the current doc as an undo point. Call it once at the
 * start of a gesture (before the first mutation of a drag), not on every frame,
 * so a whole drag collapses into a single undo step.
 */
export function useDoc(initial) {
  const [doc, setDoc] = useState(initial);
  const past = useRef([]);
  const future = useRef([]);
  const [depth, setDepth] = useState({ undo: 0, redo: 0 });

  const sync = () => setDepth({ undo: past.current.length, redo: future.current.length });

  const snapshot = useCallback(() => {
    setDoc((cur) => {
      past.current = [...past.current.slice(-HISTORY_LIMIT + 1), cur];
      future.current = [];
      return cur;
    });
    // Defer so the counters reflect the ref writes above.
    queueMicrotask(sync);
  }, []);

  /** Mutate the doc. `commit` records an undo point first (one-shot changes). */
  const update = useCallback(
    (fn, commit = true) => {
      if (commit) snapshot();
      setDoc((cur) => ({ ...cur, ...(typeof fn === "function" ? fn(cur) : fn) }));
    },
    [snapshot]
  );

  const replace = useCallback(
    (next, commit = true) => {
      if (commit) snapshot();
      setDoc(normalizeDoc(next));
    },
    [snapshot]
  );

  const undo = useCallback(() => {
    setDoc((cur) => {
      if (!past.current.length) return cur;
      const prev = past.current[past.current.length - 1];
      past.current = past.current.slice(0, -1);
      future.current = [cur, ...future.current].slice(0, HISTORY_LIMIT);
      return prev;
    });
    queueMicrotask(sync);
  }, []);

  const redo = useCallback(() => {
    setDoc((cur) => {
      if (!future.current.length) return cur;
      const next = future.current[0];
      future.current = future.current.slice(1);
      past.current = [...past.current, cur].slice(-HISTORY_LIMIT);
      return next;
    });
    queueMicrotask(sync);
  }, []);

  return { doc, setDoc, update, replace, snapshot, undo, redo, canUndo: depth.undo > 0, canRedo: depth.redo > 0 };
}
