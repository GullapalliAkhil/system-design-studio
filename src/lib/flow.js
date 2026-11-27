import { useCallback, useEffect, useRef, useState } from "react";
import { clamp } from "./geometry.js";

/** Milliseconds a request spends crossing one connection at 1x. */
export const HOP_MS = 950;

/**
 * Order the connections into the path a request takes through the design.
 *
 * Breadth-first from an entry point, so the walkthrough follows the request
 * outward the way it actually travels: client first, then whatever that reaches,
 * then the tier behind it. Each connection is walked once.
 *
 * Undirected links are traversable both ways; directed ones only forward.
 * Returns [{ edgeId, from, to }] where from/to are the direction of travel,
 * which is not always the direction the edge was drawn.
 */
export function buildFlow(doc, path = "all") {
  const boxes = [...doc.nodes, ...doc.shapes];
  const byId = new Map(boxes.map((b) => [b.id, b]));
  /* Which story is being told. A request either succeeds or it does not, so
     the two never play together: the success run takes the design end to end
     and leaves out the failure legs, the failure run takes the same route up
     to the point it breaks and comes back the way the failure leg was drawn.
     Connections with no mark on them belong to both — they are the part of
     the design that happens either way. */
  const edges = doc.edges.filter(
    (e) =>
      byId.has(e.from) &&
      byId.has(e.to) &&
      (path === "all" || !e.outcome || e.outcome === path)
  );
  if (!edges.length) return [];

  /* A request that fails is over, so the failure run ends at the leg that
     fails. How far it gets first is said on the failure leg itself: `reach`
     names the component the request gets as far as, and the run plays the
     route until it has arrived there, then turns back.

     Nothing structural could work this out. "Rate Limiter → Orders" after a
     429 from the Rate Limiter has to be dropped, while "Gateway → Rate
     Limiter" before a 429 from the Gateway has to be kept — the same shape,
     opposite answers. Only the author knows which, so the author says.
     `reach` defaults to where the failure leg starts, which is the common
     case: the component that turns the request away is the one it got to. */
  const byEdge = new Map(edges.map((e) => [e.id, e]));
  const cut = (hops) => {
    if (path !== "fail") return hops;
    const i = hops.findIndex((h) => byEdge.get(h.edgeId)?.outcome === "fail");
    if (i === -1) return hops;
    const broke = hops[i];
    const target = byEdge.get(broke.edgeId).reach || broke.from;
    const before = hops.slice(0, i);
    // Everything that happened on the way, up to arriving at that component.
    const arrived = before.findIndex((h) => h.to === target);
    return [...(arrived === -1 ? [] : before.slice(0, arrived + 1)), broke];
  };

  /* An order you have numbered yourself wins over anything derived. Walking
     the graph is a good guess, but only you know that the cache is checked
     before the database is read — and a design is explained in the order you
     choose to tell it, which is the order the numbers on the diagram promise.

     Numbered connections run first, in their number's order. Unnumbered ones
     follow in drawing order rather than being dropped, so numbering half a
     diagram never silently loses the other half. An authored hop travels the
     way its connection was drawn; Flip is how you change that. */
  const authored = edges.filter((e) => Number.isFinite(e.step));
  if (authored.length) {
    const rest = edges.filter((e) => !Number.isFinite(e.step));
    return cut(
      [...authored.sort((a, b) => a.step - b.step), ...rest].map((e) => ({
        edgeId: e.id,
        from: e.from,
        to: e.to,
      }))
    );
  }

  const out = new Map();
  const link = (a, b, edge) => {
    if (!out.has(a)) out.set(a, []);
    out.get(a).push({ to: b, edge });
  };
  for (const e of edges) {
    link(e.from, e.to, e);
    if (e.directed === false) link(e.to, e.from, e);
  }

  // An entry point is something nothing else points at — the client edge of the
  // system. Fall back to the first drawn edge when everything is in a cycle.
  const targeted = new Set(edges.map((e) => e.to));
  const start =
    boxes.find((b) => !targeted.has(b.id) && out.has(b.id))?.id ?? edges[0].from;

  const walked = new Set();
  const hops = [];
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift();
    for (const { to, edge } of out.get(cur) || []) {
      if (walked.has(edge.id)) continue;
      walked.add(edge.id);
      hops.push({ edgeId: edge.id, from: cur, to });
      queue.push(to);
    }
  }

  // Anything in a disconnected cluster still deserves a turn, appended in
  // drawing order so nothing silently disappears from the walkthrough.
  for (const e of edges) {
    if (walked.has(e.id)) continue;
    walked.add(e.id);
    hops.push({ edgeId: e.id, from: e.from, to: e.to });
  }
  return cut(hops);
}

/**
 * Transport for the walkthrough.
 *
 * One float `pos` in [0, hops.length] is the whole clock: its integer part is
 * the current hop, its fraction is how far along that hop the request is. That
 * keeps stepping, scrubbing and playback from needing to agree about two
 * separate pieces of state.
 */
export function useFlow(hops, active) {
  const total = hops.length;
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  // Mirrors `pos` so the animation frame can advance without reading state.
  const posRef = useRef(0);
  const raf = useRef(0);
  const last = useRef(null);

  const seek = useCallback((v) => {
    posRef.current = v;
    setPos(v);
  }, []);

  // A new diagram (or leaving flow mode) rewinds to the start.
  useEffect(() => {
    seek(0);
    setPlaying(false);
  }, [hops, active, seek]);

  useEffect(() => {
    if (!active || !playing || !total) return;
    // Seeded from the first frame rather than performance.now(): rAF reports the
    // frame's start time, which can sit just behind a clock read taken here, and
    // that negative first delta used to walk `pos` off the front of the run.
    last.current = null;
    const tick = (now) => {
      const dt = last.current === null ? 0 : now - last.current;
      last.current = now;
      const next = clamp(posRef.current + (dt / HOP_MS) * speed, 0, total);
      seek(next);
      if (next >= total) {
        setPlaying(false);
        return; // reached the end; stop scheduling
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [active, playing, speed, total, seek]);

  const done = total > 0 && pos >= total;
  // Always a real hop while there is anything to walk — every consumer reads
  // hops[index] directly, so this is the invariant that keeps them safe.
  const index = total ? clamp(Math.floor(pos), 0, total - 1) : 0;
  const progress = done ? 1 : pos - Math.floor(pos);

  const play = useCallback(() => {
    if (!total) return;
    // Pressing play at the end replays from the top.
    if (posRef.current >= total) seek(0);
    setPlaying(true);
  }, [total, seek]);

  return {
    hops,
    total,
    index,
    progress,
    playing,
    done,
    speed,
    setSpeed,
    play,
    pause: useCallback(() => setPlaying(false), []),
    toggle: useCallback(() => (playing ? setPlaying(false) : play()), [playing, play]),
    next: useCallback(() => {
      setPlaying(false);
      seek(Math.min(Math.floor(posRef.current) + 1, total));
    }, [total, seek]),
    prev: useCallback(() => {
      setPlaying(false);
      const from = posRef.current >= total ? total : Math.floor(posRef.current);
      seek(Math.max(from - 1, 0));
    }, [total, seek]),
    restart: useCallback(() => {
      setPlaying(false);
      seek(0);
    }, [seek]),
  };
}
