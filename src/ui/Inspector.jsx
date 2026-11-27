import { TYPE_INDEX } from "../catalog.js";
import { PALETTE } from "../theme.js";
import Requirements from "./Requirements.jsx";
import { DEFAULT_FONT_SIZE, MAX_FONT_SIZE, MIN_FONT_SIZE, textSize } from "../lib/doc.js";

function Swatches({ value, onPick }) {
  return (
    <div className="swatches">
      {PALETTE.map((c) => (
        <button
          key={c}
          className={`swatch${value === c ? " on" : ""}`}
          style={{ background: c, color: c }}
          title={c}
          onClick={() => onPick(c)}
        />
      ))}
    </div>
  );
}

/* Properties for whatever is selected, or the design brief when nothing is. */
function Body({ doc, update, sel, onDelete }) {
  if (!sel) {
    return (
      <>
        <div className="section">
          <h3>Design</h3>
          <div className="field">
            <label>Title</label>
            <input
              type="text"
              placeholder="e.g. Design Twitter"
              value={doc.title}
              onChange={(e) => update({ title: e.target.value }, false)}
            />
          </div>
          <div className="field">
            <label>Brief</label>
            <textarea
              rows="3"
              placeholder="Scope, scale, constraints…"
              value={doc.brief}
              onChange={(e) => update({ brief: e.target.value }, false)}
            />
          </div>
          {/* The design's text size. Every note follows it unless it has been
              given one of its own in the note's own panel. */}
          <div className="field">
            <label>Text size — {doc.fontSize ?? DEFAULT_FONT_SIZE}px</label>
            <input
              type="range"
              min={MIN_FONT_SIZE}
              max={MAX_FONT_SIZE}
              value={doc.fontSize ?? DEFAULT_FONT_SIZE}
              onChange={(e) => update({ fontSize: Number(e.target.value) }, false)}
            />
            <p className="meta">Applies to every note without its own size.</p>
          </div>
          <p className="meta">
            <b>{doc.nodes.length}</b> components · <b>{doc.edges.length}</b> connections ·{" "}
            <b>{doc.texts.length}</b> notes
          </p>
        </div>
      </>
    );
  }

  const { kind, id } = sel;
  const listKey = `${kind}s`;
  const item = (doc[listKey] || []).find((x) => x.id === id);
  if (!item) return null;

  const patch = (fields, commit = true) =>
    update((d) => ({ [listKey]: d[listKey].map((x) => (x.id === id ? { ...x, ...fields } : x)) }), commit);

  const meta = kind === "node" ? TYPE_INDEX[item.type] : null;

  return (
    <>
      <div className="section">
        <h3>{kind}</h3>

        {kind === "node" ? (
          <div className="field">
            <label>Label</label>
            <input
              type="text"
              value={item.label ?? ""}
              onChange={(e) => patch({ label: e.target.value }, false)}
            />
          </div>
        ) : null}

        {kind === "text" ? (
          <>
            <div className="field">
              <label>Text</label>
              <textarea rows="3" value={item.text} onChange={(e) => patch({ text: e.target.value }, false)} />
            </div>
            {/* Follows the design's size until you move this slider, which
                pins it to this note alone. */}
            <div className="field">
              <label>
                Size — {textSize(item, doc)}px
                {item.size == null ? <span className="tag">from design</span> : null}
              </label>
              <input
                type="range"
                min={MIN_FONT_SIZE}
                max={MAX_FONT_SIZE}
                value={textSize(item, doc)}
                onChange={(e) => patch({ size: Number(e.target.value) }, false)}
              />
              {item.size == null ? null : (
                <button className="btn wide" onClick={() => patch({ size: null })}>
                  Follow design size ({doc.fontSize ?? DEFAULT_FONT_SIZE}px)
                </button>
              )}
            </div>
          </>
        ) : null}

        {kind === "edge" || kind === "shape" ? (
          <div className="field">
            <label>Label</label>
            <input
              type="text"
              placeholder={kind === "edge" ? "e.g. gRPC, async" : "e.g. Region A"}
              value={item.label ?? ""}
              onChange={(e) => patch({ label: e.target.value }, false)}
            />
          </div>
        ) : null}

        {kind === "edge" ? (
          <div className="field">
            <label>Direction</label>
            <div className="segmented">
              {/* Edges saved before this option existed have no `directed`
                  field; treat anything but an explicit false as directed. */}
              <button
                className={item.directed === false ? "" : "on"}
                onClick={() => patch({ directed: true })}
              >
                <span aria-hidden="true">→</span> Directed
              </button>
              <button
                className={item.directed === false ? "on" : ""}
                onClick={() => patch({ directed: false })}
              >
                <span aria-hidden="true">↔</span> Undirected
              </button>
            </div>
          </div>
        ) : null}

        {kind === "drawing" ? (
          <div className="field">
            <label>Stroke — {item.width}px</label>
            <input
              type="range"
              min="1"
              max="10"
              value={item.width}
              onChange={(e) => patch({ width: Number(e.target.value) }, false)}
            />
          </div>
        ) : null}

        <div className="field">
          <label>Colour</label>
          <Swatches value={item.color} onPick={(c) => patch({ color: c })} />
        </div>

        {kind === "edge" || kind === "shape" ? (
          <label className="toggle">
            <input type="checkbox" checked={!!item.dashed} onChange={(e) => patch({ dashed: e.target.checked })} />
            Dashed
          </label>
        ) : null}
      </div>

      {meta?.hint ? (
        <div className="section">
          <h3>What to say about it</h3>
          <p className="hint">{meta.hint}</p>
          <p className="meta" style={{ marginTop: 9 }}>
            {meta.category}
            {meta.brand ? " · brand" : " · concept"}
          </p>
        </div>
      ) : null}

      <div className="section">
        <button className="btn danger" onClick={onDelete}>
          Delete
        </button>
      </div>
    </>
  );
}

export default function Inspector({ doc, update, sel, onDelete }) {
  return (
    <aside className="panel right">
      <Body doc={doc} update={update} sel={sel} onDelete={onDelete} />
      {/* Always available, collapsed until you want it. */}
      <Requirements doc={doc} update={update} />
    </aside>
  );
}
