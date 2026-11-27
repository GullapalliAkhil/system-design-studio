import { TYPE_INDEX } from "../catalog.js";
import { OUTCOME_MARK } from "../lib/doc.js";

const SPEEDS = [0.5, 1, 2];

const nameOf = (box) =>
  box ? box.label || TYPE_INDEX[box.type]?.name || box.kind || "shape" : "?";

export default function FlowBar({ flow, boxById, edgeById = {}, path = null, setPath, onExit }) {
  const { hops, total, index, progress, playing, done } = flow;

  if (!total) {
    return (
      <div className="flowbar empty">
        <span className="meta">
          Connect two components with <b>E</b>, then press play to watch a request travel.
        </span>
        <button className="btn icon" title="Exit flow" onClick={onExit}>
          ✕
        </button>
      </div>
    );
  }

  const hop = hops[index];
  const from = boxById[hop.from];
  const to = boxById[hop.to];
  const edge = edgeById[hop.edgeId];
  // What this leg is: its mark, then the path if it has one, else its label.
  const said = edge
    ? [OUTCOME_MARK[edge.outcome] || "", edge.path || edge.label].filter(Boolean).join(" ")
    : "";
  const hint = to && to.type ? TYPE_INDEX[to.type]?.hint : null;
  // Whole bar fills across the run, not just within the current hop.
  const pct = ((index + progress) / total) * 100;

  return (
    <div className="flowbar">
      {/* The payload on this hop, above the transport rather than squeezed
          into it: a schema is several lines and wants to be read, not
          glanced at. It appears only on hops that carry one. */}
      {edge?.schema?.trim() ? (
        <pre className="flow-schema" style={{ borderColor: edge.color }}>
          {edge.path ? <b style={{ color: edge.color }}>{edge.path}</b> : null}
          {edge.path ? "\n" : null}
          {edge.schema}
        </pre>
      ) : null}

      <div className="flow-progress" aria-hidden="true">
        <i style={{ width: `${done ? 100 : pct}%` }} />
      </div>

      <div className="flow-row">
        <button className="btn icon" title="Restart" onClick={flow.restart}>
          ⟲
        </button>
        <button className="btn icon" title="Previous hop" onClick={flow.prev} disabled={index === 0 && !done}>
          ⏮
        </button>
        <button
          className="btn icon play"
          title={playing ? "Pause" : done ? "Replay" : "Play"}
          onClick={flow.toggle}
        >
          {playing ? "❚❚" : "▶"}
        </button>
        <button className="btn icon" title="Next hop" onClick={flow.next} disabled={done}>
          ⏭
        </button>

        <span className="flow-count">
          {done ? total : index + 1}/{total}
        </span>

        <div className="divider" />

        <div className="flow-hop">
          <span className="flow-path">
            <b>{nameOf(from)}</b>
            <em>{hop.directedLabel || "→"}</em>
            <b>{nameOf(to)}</b>
            {/* What this leg is and how it ended, in the colour it was drawn:
                the whole point of marking a connection is being able to read
                it while the request is on it. */}
            {said ? (
              <span className="flow-tag" style={{ color: edge.color, borderColor: edge.color }}>
                {said}
              </span>
            ) : null}
          </span>
          {hint ? <span className="flow-hint">{hint}</span> : null}
        </div>

        <div className="spacer" />

        {/* Which run. Offered only once the design says which legs are the
            failure ones — until then there is only one story to tell. */}
        {path ? (
          <>
            <div className="segmented tiny" role="group" aria-label="Which path">
              <button className={path === "ok" ? "on" : ""} onClick={() => setPath("ok")} title="Play the happy path, end to end">
                ✓ Success
              </button>
              <button className={path === "fail" ? "on" : ""} onClick={() => setPath("fail")} title="Play the same route up to where it breaks">
                ✗ Failure
              </button>
            </div>
            <div className="divider" />
          </>
        ) : null}

        <div className="segmented tiny" role="group" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button
              key={s}
              className={flow.speed === s ? "on" : ""}
              onClick={() => flow.setSpeed(s)}
              title={`${s}× speed`}
            >
              {s}×
            </button>
          ))}
        </div>

        <button className="btn icon" title="Exit flow" onClick={onExit}>
          ✕
        </button>
      </div>
    </div>
  );
}
