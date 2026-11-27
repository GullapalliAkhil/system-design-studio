import { Icon } from "../icons.jsx";
import { TYPE_INDEX } from "../catalog.js";
import { PAPER, T, mix, onPaper } from "../theme.js";
import { OUTCOME_MARK, labelScale, textSize } from "../lib/doc.js";
import {
  contentBounds,
  edgeGeometry,
  edgeLanes,
  pointOnEdge,
  stepPin,
  strokePath,
  wrapText,
} from "../lib/geometry.js";

/**
 * The diagram as a flat picture: no selection, no pointer handlers, no flow
 * overlay — just what the document says, sized to its own content rather than
 * to a viewport.
 *
 * Canvas.jsx draws the same objects and is deliberately not reused: almost
 * every element it renders carries interaction with it (fat transparent hit
 * areas, cursors, armed-endpoint styling), none of which belongs on a page.
 * What the two share — geometry, wrapping, the icon set — is already factored
 * out, so this stays a renderer and nothing else.
 *
 * `ids` prefixes every SVG id. Markers and clip paths are document-global, so
 * a sheet rendered alongside the live canvas must not reuse its names.
 */
export default function Diagram({ doc, curved = true, padding = 48, ids = "sheet", texts = doc.texts }) {
  /* `texts` is which notes belong in the picture — the caller may be setting
     the rest as text elsewhere. The ones left out are not merely hidden: the
     frame is measured without them too, or the diagram would float in a field
     of white where they used to be. */
  const shown = texts === doc.texts ? doc : { ...doc, texts };
  const b = contentBounds(shown, padding);
  const boxById = Object.fromEntries([...doc.nodes, ...doc.shapes].map((o) => [o.id, o]));
  const lanes = edgeLanes(doc.edges);
  // The diagram's own labels scale together, on paper as on the canvas.
  const ls = labelScale(doc);

  // One arrowhead per colour actually used — markers cannot inherit `stroke`.
  const heads = [...new Set(doc.edges.map((e) => onPaper(e.color || T.textMuted)))];
  const headId = (c) => `${ids}-arw-${heads.indexOf(c)}`;

  return (
    <svg
      className="diagram"
      viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`}
      preserveAspectRatio="xMidYMid meet"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        {heads.map((c) => (
          <marker
            key={c}
            id={headId(c)}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M0,1 L9,5 L0,9 z" fill={c} />
          </marker>
        ))}
      </defs>

      <rect className="paper" x={b.x} y={b.y} width={b.w} height={b.h} fill={PAPER.canvas} />

      {/* Group boxes sit behind what they hold. */}
      {doc.shapes.map((s) => {
        const stroke = onPaper(s.color);
        const dash = s.dashed ? "6 4" : undefined;
        return (
          <g key={s.id}>
            {s.kind === "ellipse" ? (
              <ellipse
                cx={s.x + s.w / 2}
                cy={s.y + s.h / 2}
                rx={s.w / 2}
                ry={s.h / 2}
                fill="none"
                stroke={stroke}
                strokeWidth="1.6"
                strokeDasharray={dash}
              />
            ) : (
              <rect
                x={s.x}
                y={s.y}
                width={s.w}
                height={s.h}
                rx="8"
                fill="none"
                stroke={stroke}
                strokeWidth="1.6"
                strokeDasharray={dash}
              />
            )}
            {s.label ? (
              <text x={s.x + 10} y={s.y - 6 * ls} fontSize={12 * ls} fill={stroke}>
                {s.label}
              </text>
            ) : null}
          </g>
        );
      })}

      {doc.drawings.map((d) => (
        <path
          key={d.id}
          d={strokePath(d.points)}
          fill="none"
          stroke={onPaper(d.color)}
          strokeWidth={d.width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}

      {doc.edges.map((e) => {
        const a = boxById[e.from];
        const z = boxById[e.to];
        if (!a || !z) return null; // endpoint deleted
        const g = edgeGeometry(a, z, curved, lanes.get(e.id) || 0);
        const color = onPaper(e.color || T.textMuted);
        const plate = [OUTCOME_MARK[e.outcome] || "", e.path || e.label].filter(Boolean).join(" ");
        const pin = Number.isFinite(e.step) ? stepPin(g, ls) : null;
        return (
          <g key={e.id}>
            <path
              d={g.d}
              fill="none"
              stroke={color}
              strokeWidth="1.6"
              strokeDasharray={e.dashed ? "6 4" : undefined}
              markerStart={e.directed === false ? `url(#${headId(color)})` : undefined}
              markerEnd={`url(#${headId(color)})`}
            />
            {plate ? (
              <>
                {/* The label has to punch a hole in the line it sits on. */}
                <rect
                  x={g.mid.x - (plate.length * 3.2 + 5) * ls}
                  y={g.mid.y - 9 * ls}
                  width={(plate.length * 6.4 + 10) * ls}
                  height={18 * ls}
                  rx={4 * ls}
                  fill={PAPER.canvas}
                  stroke={e.outcome ? color : PAPER.border}
                />
                <text
                  x={g.mid.x}
                  y={g.mid.y + 4 * ls}
                  fontSize={11 * ls}
                  fill={e.outcome ? color : PAPER.textMuted}
                  textAnchor="middle"
                >
                  {plate}
                </text>
              </>
            ) : null}
            {/* The order the design is told in, on the page as on the canvas —
                and after the plate, so a long label cannot hide it. */}
            {pin ? (
              <>
                <circle cx={pin.x} cy={pin.y} r={9 * ls} fill={PAPER.canvas} stroke={color} strokeWidth="1.2" />
                <text x={pin.x} y={pin.y + 4 * ls} fontSize={10 * ls} fill={color} textAnchor="middle" fontWeight="700">
                  {e.step}
                </text>
              </>
            ) : null}
          </g>
        );
      })}

      {doc.nodes.map((n) => {
        const meta = TYPE_INDEX[n.type] || {};
        const color = onPaper(n.color || meta.color || T.accent);
        const label = n.label ?? meta.name ?? n.type;
        return (
          <g key={n.id}>
            {/* A wash of the component's own colour instead of the canvas's
                glow: on paper the hue is what tells two tiers apart. */}
            <rect
              x={n.x}
              y={n.y}
              width={n.w}
              height={n.h}
              rx="12"
              fill={mix(color, PAPER.canvas, 0.93)}
              stroke={color}
              strokeWidth="1.3"
            />
            <Icon type={n.type} color={color} x={n.x + (n.w - 36) / 2} y={n.y + 11} size={36} />
            {wrapText(label, n.w - 14, 11 * ls, 2).map((ln, i) => (
              <text
                key={i}
                x={n.x + n.w / 2}
                y={n.y + 62 + i * 13 * ls}
                fontSize={11 * ls}
                fill={PAPER.text}
                textAnchor="middle"
              >
                {ln}
              </text>
            ))}
          </g>
        );
      })}

      {shown.texts.map((t) => {
        const size = textSize(t, doc);
        return (
          <text key={t.id} x={t.x} y={t.y} fontSize={size} fill={onPaper(t.color)} xmlSpace="preserve">
            {String(t.text)
              .split("\n")
              .map((line, i) => (
                <tspan key={i} x={t.x} dy={i ? size * 1.25 : 0}>
                  {line === "" ? " " : line}
                </tspan>
              ))}
          </text>
        );
      })}
    </svg>
  );
}
