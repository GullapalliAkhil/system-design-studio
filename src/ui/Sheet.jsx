import Diagram from "./Diagram.jsx";
import { TYPE_INDEX } from "../catalog.js";
import { buildFlow } from "../lib/flow.js";
import { OUTCOME_MARK, textSize } from "../lib/doc.js";
import { shapeCaption } from "../lib/geometry.js";

/**
 * The design as a document rather than a canvas: what you get when you print,
 * and so what lands in the PDF.
 *
 * It is hidden on screen and laid out by the print stylesheet. Everything on
 * it is derived from the document — there is nothing extra to fill in before
 * exporting, and nothing stored that could fall out of step with the diagram.
 * Sections with nothing in them are left out entirely rather than printed as
 * empty headings.
 */
export default function Sheet({ doc, curved = true }) {
  const boxById = Object.fromEntries([...doc.nodes, ...doc.shapes].map((b) => [b.id, b]));
  const nameOf = (id) => {
    const b = boxById[id];
    if (!b) return "—";
    return b.label || TYPE_INDEX[b.type]?.name || b.type || "box";
  };

  // Components grouped the way the palette groups them, so the inventory reads
  // tier by tier instead of in the order things happened to be dropped.
  const byCategory = new Map();
  for (const n of doc.nodes) {
    const meta = TYPE_INDEX[n.type] || {};
    const cat = meta.category || "Other";
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push({ label: n.label || meta.name || n.type, meta });
  }

  const hops = buildFlow(doc);
  // Loose notes are printed under their own heading, so they alone are not a
  // figure; a caption always has the shape it names to keep it company.
  const drawn = doc.nodes.length || doc.shapes.length || doc.drawings.length;

  /* Writing splits in two. A caption — written in a box or just under it — is
     what names an otherwise empty rectangle or circle, so it stays in the
     picture. Everything else is a note: it is set as text under its own
     heading, in the order it sits on the canvas (down the page, then across),
     where it can be selected, searched and quoted. Nothing is printed twice. */
  const written = doc.texts.filter((t) => t.text.trim());
  const captions = written.filter((t) => shapeCaption(t, doc.shapes, textSize(t, doc)));
  const notes = written
    .filter((t) => !captions.includes(t))
    .sort((a, b) => a.y - b.y || a.x - b.x);

  return (
    <article className="sheet">
      <header className="sheet-head">
        <h1>{doc.title || "Untitled design"}</h1>
        <p className="sheet-meta">
          {new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}
          {" · "}
          {doc.nodes.length} components · {doc.edges.length} connections
        </p>
      </header>

      {doc.brief ? (
        <section className="sheet-block">
          <h2>Brief</h2>
          {/* Kept as typed: the brief is usually written as short lines. */}
          <p className="sheet-brief">{doc.brief}</p>
        </section>
      ) : null}

      {/* The two checklists are separate sections rather than two columns of
          one: each is read on its own, and a long requirement needs the width
          of the page rather than half of it. */}
      {[
        ["Functional Requirements", doc.fr],
        ["Non-Functional Requirements", doc.nfr],
      ].map(([name, list]) =>
        list.length ? (
          <section className="sheet-block" key={name}>
            <h2>{name}</h2>
            <ul className="sheet-checks">
              {list.map((t) => (
                <li key={t.id}>
                  {/* A printed box reads as a box, so the mark is drawn rather
                      than relying on a checkbox control. */}
                  <span className="tick">{t.done ? "☑" : "☐"}</span>
                  {t.text}
                </li>
              ))}
            </ul>
          </section>
        ) : null
      )}

      {drawn ? (
        <section className="sheet-block sheet-figure">
          <h2>Diagram</h2>
          {/* Only the captions: loose notes are set as text under Notes below
              rather than printed twice. */}
          <Diagram doc={doc} curved={curved} ids="sheet" texts={captions} />
        </section>
      ) : null}

      {notes.length ? (
        <section className="sheet-block">
          <h2>Notes</h2>
          <ul className="sheet-notes">
            {notes.map((t) => (
              <li key={t.id}>{t.text}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {byCategory.size ? (
        <section className="sheet-block">
          <h2>Components</h2>
          {[...byCategory].map(([cat, items]) => (
            <div key={cat} className="sheet-group">
              <h3>{cat}</h3>
              <ul className="sheet-list">
                {items.map((it, i) => (
                  <li key={i}>
                    <b>{it.label}</b>
                    {it.meta.hint ? <span className="sheet-hint"> — {it.meta.hint}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}

      {hops.length ? (
        <section className="sheet-block">
          <h2>Request Walkthrough</h2>
          <p className="sheet-note">The path a request takes through the design, in order.</p>
          <ol className="sheet-steps">
            {hops.map((h) => {
              const e = doc.edges.find((x) => x.id === h.edgeId);
              const said = [OUTCOME_MARK[e?.outcome] || "", e?.path || e?.label].filter(Boolean).join(" ");
              return (
                <li key={h.edgeId}>
                  {nameOf(h.from)} <span className="arrow">→</span> {nameOf(h.to)}
                  {said ? <span className="sheet-hint"> ({said})</span> : null}
                  {/* The payload has room on paper that it never has on the
                      canvas, so this is where it finally gets printed. */}
                  {e?.schema?.trim() ? <pre className="sheet-schema">{e.schema}</pre> : null}
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      <footer className="sheet-foot">System Design Studio</footer>
    </article>
  );
}
