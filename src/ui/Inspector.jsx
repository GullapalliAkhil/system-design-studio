import { TYPE_INDEX } from "../catalog.js";
import { PALETTE, T } from "../theme.js";
import Requirements from "./Requirements.jsx";
import {
  DEFAULT_FONT_SIZE,
  MAX_FONT_SIZE,
  MAX_LABEL_SCALE,
  MIN_FONT_SIZE,
  MIN_LABEL_SCALE,
  OUTCOMES,
  labelScale,
  textSize,
} from "../lib/doc.js";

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

/** What to call a box in a list: its own label, else its component's name. */
const nameOfBox = (b) =>
  b ? b.label || TYPE_INDEX[b.type]?.name || b.type || (b.kind === "ellipse" ? "ellipse" : "box") : "—";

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
          {/* The diagram's own writing — component names, connection labels,
              step numbers. Separate from the notes, because zoomed out to fit
              a whole design these are what stop being readable first. */}
          <div className="field">
            <label>Label size — {Math.round(labelScale(doc) * 100)}%</label>
            <input
              type="range"
              min={MIN_LABEL_SCALE * 100}
              max={MAX_LABEL_SCALE * 100}
              step="5"
              value={labelScale(doc) * 100}
              onChange={(e) => update({ labelScale: Number(e.target.value) / 100 }, false)}
            />
            <p className="meta">Component and connection labels, everywhere — on screen and in the PDF.</p>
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

  // One past the highest number already handed out, so "Next" always lands
  // at the end of the flow rather than colliding with a step already there.
  const nextStep = Math.max(0, ...doc.edges.map((e) => (Number.isFinite(e.step) ? e.step : 0))) + 1;
  // Anything a request can arrive at — a component or a group box.
  const boxes = [...doc.nodes, ...doc.shapes];

  /* Marking a connection also gives it the conventional colour — but only
     while it is still the grey it was drawn in. A connection that has been
     given a colour on purpose keeps it. */
  const mark = (outcome) => {
    const fields = { outcome };
    if (item.color === T.textMuted || item.color === undefined) {
      fields.color = outcome === "ok" ? T.green : outcome === "fail" ? T.red : T.textMuted;
    }
    patch(fields);
  };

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
            {/* Which end the head sits on, without redrawing the connection.
                Swapping the endpoints rather than hiding a flag keeps the
                walkthrough honest: the request travels the way it points. */}
            <button
              className="btn wide"
              title="Point this connection the other way"
              onClick={() => patch({ from: item.to, to: item.from })}
            >
              ⇄ Flip direction
            </button>
            <p className="meta" style={{ marginTop: 7 }}>
              Draw a second connection back the other way to mark what happens on success and
              on failure — the two run side by side.
            </p>
          </div>
        ) : null}

        {kind === "edge" ? (
          <div className="field">
            <label>Outcome</label>
            <div className="segmented">
              <button className={item.outcome ? "" : "on"} onClick={() => mark(null)}>
                Plain
              </button>
              {OUTCOMES.map((o) => (
                <button key={o.id} className={item.outcome === o.id ? "on" : ""} onClick={() => mark(o.id)}>
                  <span aria-hidden="true">{o.mark}</span> {o.name}
                </button>
              ))}
            </div>
            <p className="meta" style={{ marginTop: 7 }}>
              Shown on the line, in the walkthrough and in the PDF. The <b>Success</b> run leaves
              failure legs out; the <b>Failure</b> run ends here.
            </p>

            {/* How far the request got before this leg turned it back. Said
                here rather than worked out from the drawing, because the
                drawing cannot tell "the gateway asked the rate limiter" from
                "the rate limiter forwarded to the service". */}
            {item.outcome === "fail" ? (
              <div className="field reach" style={{ marginTop: 11, marginBottom: 0 }}>
                <label>Request reaches</label>
                <select
                  value={item.reach ?? ""}
                  onChange={(e) => patch({ reach: e.target.value || null })}
                >
                  <option value="">{nameOfBox(boxes.find((b) => b.id === item.from))} (where this starts)</option>
                  {boxes
                    .filter((b) => b.id !== item.from)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {nameOfBox(b)}
                      </option>
                    ))}
                </select>
                <p className="meta">
                  The failure run plays the route until the request has got this far, then comes
                  back along this connection. Nothing past it happens.
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Numbering a connection takes the walkthrough off the graph-walking
            guess and onto the order you would actually explain the design in.
            The numbers are on the diagram whether or not anyone plays it. */}
        {kind === "edge" ? (
          <div className="field">
            <label>Flow step{item.step == null ? <span className="tag">auto</span> : null}</label>
            <div className="row">
              <input
                type="number"
                min="1"
                placeholder="auto"
                value={item.step ?? ""}
                onChange={(e) => patch({ step: e.target.value === "" ? null : Number(e.target.value) }, false)}
              />
              <button className="btn" title="Put this connection at the end of the flow" onClick={() => patch({ step: nextStep })}>
                Next
              </button>
            </div>
            <p className="meta">
              Numbered connections play in order, and the number is drawn on the line. Unnumbered
              ones follow at the end; number nothing and the walkthrough works it out from the
              diagram as before.
            </p>
          </div>
        ) : null}

        {kind === "edge" ? (
          <>
            <div className="field">
              <label>API path</label>
              <input
                type="text"
                className="mono"
                placeholder="POST /v1/orders"
                value={item.path ?? ""}
                onChange={(e) => patch({ path: e.target.value }, false)}
              />
              <p className="meta">Drawn on the line in place of the label, and called out at this hop.</p>
            </div>
            {/* Too big for the canvas, so it lives in the walkthrough and the
                PDF — where there is room to read it. */}
            <div className="field">
              <label>Schema</label>
              <textarea
                rows="6"
                className="mono"
                placeholder={'{\n  "id": "uuid",\n  "items": [...]\n}'}
                value={item.schema ?? ""}
                onChange={(e) => patch({ schema: e.target.value }, false)}
              />
              <p className="meta">Request or response payload. Shown while the request is on this hop.</p>
            </div>
          </>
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
