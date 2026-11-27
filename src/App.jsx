import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Palette from "./ui/Palette.jsx";
import Canvas from "./ui/Canvas.jsx";
import Inspector from "./ui/Inspector.jsx";
import FlowBar from "./ui/FlowBar.jsx";
import Sheet from "./ui/Sheet.jsx";
import { TYPE_INDEX } from "./catalog.js";
import { T } from "./theme.js";
import { emptyDoc, loadDoc, saveDoc, useDoc } from "./lib/doc.js";
import { NODE_H, NODE_W, clamp, contentBounds, freeSpot, snapTo, uid } from "./lib/geometry.js";
import { buildFlow, useFlow } from "./lib/flow.js";

/* The tab's own name, taken before anything has had a chance to change it.
   Printing borrows the title bar for the design's name and hands it back. */
const APP_TITLE = typeof document === "undefined" ? "System Design Studio" : document.title;

const TOOLS = [
  { id: "select", key: "v", glyph: "↖", title: "Select / move (V)" },
  { id: "pan", key: "h", glyph: "✋", title: "Pan (H) — or hold Alt. ⇧-drag moves the diagram itself" },
  { id: "edge", key: "e", glyph: "⟶", title: "Connect two components (E)" },
  { id: "text", key: "t", glyph: "T", title: "Text (T)" },
  { id: "rect", key: "r", glyph: "▭", title: "Group box (R)" },
  { id: "ellipse", key: "o", glyph: "◯", title: "Ellipse (O)" },
  { id: "pen", key: "p", glyph: "✎", title: "Freehand (P)" },
];

export default function App() {
  const initial = useMemo(() => loadDoc(), []);
  const { doc, update, replace, snapshot, undo, redo, canUndo, canRedo } = useDoc(initial);

  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [tool, setTool] = useState("select");
  const [sel, setSel] = useState(null);
  const [snap, setSnap] = useState(true);
  const [curved, setCurved] = useState(true);
  const [directed, setDirected] = useState(true); // default for newly drawn edges
  const [flowOn, setFlowOn] = useState(false);
  const [flowPath, setFlowPath] = useState("ok"); // which run: "ok" or "fail"
  const [printing, setPrinting] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(true);

  // The walkthrough is derived from the diagram, so it re-plans whenever the
  // graph changes rather than being a second thing to keep in sync.
  const hops = useMemo(() => buildFlow(doc, flowPath), [doc, flowPath]);
  // Only worth offering the two runs once the design says which legs are which.
  const marked = useMemo(() => doc.edges.some((e) => e.outcome), [doc.edges]);
  const flow = useFlow(hops, flowOn);
  const boxById = useMemo(
    () => Object.fromEntries([...doc.nodes, ...doc.shapes].map((b) => [b.id, b])),
    [doc.nodes, doc.shapes]
  );
  const edgeById = useMemo(() => Object.fromEntries(doc.edges.map((e) => [e.id, e])), [doc.edges]);

  const svgRef = useRef(null);

  /* Best-effort autosave; loadDoc() reads it back on next boot. */
  useEffect(() => {
    saveDoc(doc);
  }, [doc]);

  function addNode(type) {
    const meta = TYPE_INDEX[type] || {};
    const r = svgRef.current.getBoundingClientRect();
    // What the canvas is currently showing, in world coordinates. New
    // components fill the visible space instead of piling onto one spot.
    const visible = {
      x: -view.x / view.k,
      y: -view.y / view.k,
      w: r.width / view.k,
      h: r.height / view.k,
    };
    const spot = freeSpot([...doc.nodes, ...doc.shapes], visible);
    const node = {
      id: uid("n"),
      type,
      x: snapTo(spot.x, snap),
      y: snapTo(spot.y, snap),
      w: NODE_W,
      h: NODE_H,
      label: meta.name || type,
      color: meta.color || T.accent,
    };
    update((d) => ({ nodes: [...d.nodes, node] }));
    setSel({ kind: "node", id: node.id });
  }

  function deleteSelection() {
    if (!sel) return;
    const { kind, id } = sel;
    update((d) => {
      const next = { [`${kind}s`]: d[`${kind}s`].filter((x) => x.id !== id) };
      // Connections to a deleted endpoint have nowhere left to attach.
      if (kind === "node" || kind === "shape") {
        next.edges = d.edges.filter((e) => e.from !== id && e.to !== id);
      }
      return next;
    });
    setSel(null);
  }

  // An overlay, not a mode: the diagram stays live and editable while a
  // request plays over it, so you can check the design and the flow together.
  function toggleFlow() {
    setFlowOn((on) => !on);
  }

  function zoomToFit() {
    const r = svgRef.current.getBoundingClientRect();
    const b = contentBounds(doc);
    const k = clamp(Math.min(r.width / b.w, r.height / b.h), 0.15, 2);
    setView({ k, x: r.width / 2 - (b.x + b.w / 2) * k, y: r.height / 2 - (b.y + b.h / 2) * k });
  }

  /* ── Export ────────────────────────────────────────── */
  /* There is no server to render a PDF, so the browser's own print pipeline is
     the export: a hidden sheet, a print stylesheet, and "Save as PDF" in the
     dialog. The output is vector and its text is real text — searchable and
     selectable — which no canvas-to-image route would give.

     The sheet is only in the DOM while printing, so an export never costs the
     canvas a second copy of every node. `beforeprint` is what both paths go
     through, the button and the browser's own ⌘P, and flushSync is what makes
     React commit it before the page is laid out for paper. */
  useEffect(() => {
    const before = () => {
      /* The browser names the saved file after the page title and prints that
         title in the running header, so the design lends it its own name for
         the duration — "Rate Limiter.pdf", not "System Design Studio.pdf". */
      document.title = doc.title.trim() || "Untitled design";
      flushSync(() => setPrinting(true));
    };
    const after = () => {
      document.title = APP_TITLE;
      setPrinting(false);
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [doc.title]);

  /* The sheet is drawn from the document alone, so a selection or a flow run
     in progress has no effect on it — nothing to tidy up first. */
  const exportPdf = () => window.print();

  function clearAll() {
    if (doc.nodes.length && !confirm("Clear the whole canvas? This can still be undone with ⌘Z.")) return;
    replace({ ...emptyDoc(), title: doc.title, brief: doc.brief, fr: doc.fr, nfr: doc.nfr });
    setSel(null);
  }

  /* ── Keyboard ──────────────────────────────────────── */
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelection();
        return;
      }
      if (e.key.toLowerCase() === "f" && !mod) {
        toggleFlow();
        return;
      }
      /* Keyed off the physical key: Alt+1 on a Mac types "¡", so `e.key` is
         no use for a modifier shortcut over a digit. */
      if (e.altKey && e.code === "Digit1") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (flowOn) {
        if (e.key === " ") {
          e.preventDefault();
          flow.toggle();
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          flow.next();
          return;
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          flow.prev();
          return;
        }
      }
      if (e.key === "Escape") {
        if (flowOn) {
          setFlowOn(false);
          return;
        }
        setSel(null);
        setTool("select");
        return;
      }
      const t = TOOLS.find((x) => x.key === e.key.toLowerCase());
      if (t && !mod) setTool(t.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, doc, undo, redo, flowOn, flow]);

  return (
    <div className={`app${paletteOpen ? "" : " no-palette"}`}>
      <header className="topbar">
        <div className="brand">
          System Design Studio <small>· {doc.title || "untitled"}</small>
        </div>

        <div className="divider" />
        {TOOLS.map((t) => (
          <button
            key={t.id}
            className={`btn icon${tool === t.id ? " active" : ""}`}
            title={t.title}
            onClick={() => setTool(t.id)}
          >
            {t.glyph}
          </button>
        ))}

        <div className="divider" />
        <button className="btn icon" title="Undo (⌘Z)" disabled={!canUndo} onClick={undo}>
          ↶
        </button>
        <button className="btn icon" title="Redo (⇧⌘Z)" disabled={!canRedo} onClick={redo}>
          ↷
        </button>

        <div className="spacer" />

        <label className="toggle" title="Snap positions to the 10px grid">
          <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
          Snap
        </label>
        <label className="toggle" title="Draw connections as curves">
          <input type="checkbox" checked={curved} onChange={(e) => setCurved(e.target.checked)} />
          Curved
        </label>
        <label className="toggle" title="On: new links point one way. Off: undirected, arrows at both ends.">
          <input type="checkbox" checked={directed} onChange={(e) => setDirected(e.target.checked)} />
          Arrow
        </label>

        <div className="divider" />
        <button
          className={`btn${flowOn ? " active" : ""}`}
          title="Watch a request travel the design (F)"
          onClick={toggleFlow}
        >
          ⏱ Flow
        </button>
        <button className="btn" title="Save the whole design as a PDF (⌘P)" onClick={exportPdf}>
          ⎙ PDF
        </button>
        <button className="btn danger" onClick={clearAll}>
          Clear
        </button>
      </header>

      <Palette onAdd={addNode} open={paletteOpen} onToggle={() => setPaletteOpen((v) => !v)} />

      <div className={`stage tool-${tool}`}>
        <Canvas
          svgRef={svgRef}
          doc={doc}
          update={update}
          snapshot={snapshot}
          view={view}
          setView={setView}
          tool={tool}
          setTool={setTool}
          sel={sel}
          setSel={setSel}
          snap={snap}
          curved={curved}
          directed={directed}
          flow={flowOn ? flow : null}
        />

        <div className="hud">
          <button className="btn icon" title="Zoom out" onClick={() => setView((v) => ({ ...v, k: clamp(v.k / 1.2, 0.15, 4) }))}>
            −
          </button>
          <span className="zoom-label">{Math.round(view.k * 100)}%</span>
          <button className="btn icon" title="Zoom in" onClick={() => setView((v) => ({ ...v, k: clamp(v.k * 1.2, 0.15, 4) }))}>
            +
          </button>
          <div className="divider" />
          <button className="btn" onClick={zoomToFit}>
            Fit
          </button>
          <button className="btn" onClick={() => setView({ x: 0, y: 0, k: 1 })}>
            100%
          </button>
        </div>

        {flowOn ? (
          <FlowBar
            flow={flow}
            boxById={boxById}
            edgeById={edgeById}
            path={marked ? flowPath : null}
            setPath={setFlowPath}
            onExit={() => setFlowOn(false)}
          />
        ) : null}

        {!flowOn && tool === "edge" ? (
          <div className="hint-bar">
            Click the source component, then the target. <b>Esc</b> to cancel.
          </div>
        ) : null}
        {!flowOn && tool === "pan" ? (
          <div className="hint-bar">
            Dragging moves the view. Hold <b>⇧</b> to move the whole diagram instead.
          </div>
        ) : null}
        {!flowOn && tool === "select" && !doc.nodes.length && !doc.texts.length ? (
          <div className="hint-bar">
            Pick a component from the left — or <b>double-click anywhere</b> to write.
          </div>
        ) : null}
      </div>

      <Inspector doc={doc} update={update} sel={sel} onDelete={deleteSelection} />

      {/* Mounted only for the duration of a print. */}
      {printing ? <Sheet doc={doc} curved={curved} /> : null}
    </div>
  );
}
