import { useEffect, useRef, useState } from "react";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;
const DRAG_THRESHOLD = 6;

function clampZoom(value) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(value.toFixed(2))));
}

function wrapLabel(text, maxLen = 12) {
  const words = String(text || "").split(/\s+/);
  const lines = [];
  let current = "";

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxLen && current) {
      lines.push(current);
      current = word;
      if (lines.length === 2) break;
    } else {
      current = next;
    }
  }
  if (lines.length < 2 && current) {
    lines.push(current.length > maxLen ? `${current.slice(0, maxLen - 1)}…` : current);
  }
  return lines;
}

function buildTopicTree(topic, messages = []) {
  const root = {
    id: "root",
    name: topic,
    whyItMatters: "",
    depth: 0,
    explored: true,
    children: [],
  };

  const nodeMap = new Map();
  nodeMap.set(topic.trim().toLowerCase(), root);

  const registerChild = (parent, concept) => {
    const name = String(concept?.name || "").trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (nodeMap.has(key)) return;
    if (parent.depth >= 2) return;
    if (parent.children.length >= 4) return;

    const child = {
      id: `${parent.id}-${parent.children.length}`,
      name,
      whyItMatters: String(concept?.whyItMatters || "").trim(),
      depth: parent.depth + 1,
      explored: false,
      children: [],
    };
    parent.children.push(child);
    nodeMap.set(key, child);
  };

  let activeParent = root;

  for (const msg of messages) {
    if (msg.role === "user" && msg.input) {
      const promptText = msg.input.trim();
      const quotedMatch = promptText.match(/["“]([^"”]+)["”]/);
      const candidateKey = (quotedMatch ? quotedMatch[1] : promptText).trim().toLowerCase();

      let matched = nodeMap.get(candidateKey);
      if (!matched) {
        for (const [key, node] of nodeMap.entries()) {
          if (key !== topic.trim().toLowerCase() && candidateKey.includes(key)) {
            matched = node;
            break;
          }
        }
      }

      if (matched) {
        matched.explored = true;
        activeParent = matched;
      } else {
        activeParent = root;
      }
    }

    if (msg.role === "assistant" && Array.isArray(msg.output?.concepts)) {
      for (const concept of msg.output.concepts) {
        registerChild(activeParent, concept);
      }
    }
  }

  return root;
}

function layoutTree(root) {
  const cx = 210;
  const cy = 210;
  const nodes = [];
  const edges = [];

  root.x = cx;
  root.y = cy;
  nodes.push(root);

  const count = root.children.length;
  if (count === 0) return { nodes, edges };

  const r1 = 102;
  const r2 = 172;
  const sector = (2 * Math.PI) / count;

  root.children.forEach((child, i) => {
    const angle = -Math.PI / 2 + i * sector;
    child.x = cx + r1 * Math.cos(angle);
    child.y = cy + r1 * Math.sin(angle);
    nodes.push(child);
    edges.push({ from: root, to: child, depth: 1 });

    const subCount = child.children.length;
    if (subCount > 0) {
      const spread = Math.min(sector * 0.78, subCount * 0.34);
      child.children.forEach((sub, j) => {
        const offset =
          subCount === 1 ? 0 : -spread / 2 + (spread * j) / (subCount - 1);
        const subAngle = angle + offset;
        sub.x = cx + r2 * Math.cos(subAngle);
        sub.y = cy + r2 * Math.sin(subAngle);
        nodes.push(sub);
        edges.push({ from: child, to: sub, depth: 2 });
      });
    }
  });

  return { nodes, edges };
}

function getTouchDistance(touches) {
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
}

export function ConceptGraph({
  topic,
  messages = [],
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onExploreConcept,
  disabled,
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });
  const pinchRef = useRef({ active: false, startDist: 0, startZoom: 1 });

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [topic]);

  const tree = topic ? buildTopicTree(topic, messages) : null;
  const { nodes, edges } = tree ? layoutTree(tree) : { nodes: [], edges: [] };
  const branchCount = Math.max(0, nodes.length - 1);

  function zoomIn() {
    setZoom((z) => clampZoom(z + ZOOM_STEP));
  }

  function zoomOut() {
    setZoom((z) => clampZoom(z - ZOOM_STEP));
  }

  function resetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function handlePointerDown(e) {
    if (e.pointerType === "touch") return; // handled by touch events for pinch support
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
    setIsDragging(true);
  }

  function handlePointerMove(e) {
    if (e.pointerType === "touch" || !dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > DRAG_THRESHOLD) {
      dragRef.current.moved = true;
    }
    setPan({ x: dragRef.current.originX + dx, y: dragRef.current.originY + dy });
  }

  function handlePointerUp(e) {
    if (e.pointerType === "touch") return;
    dragRef.current.active = false;
    setIsDragging(false);
  }

  function handleTouchStart(e) {
    if (e.touches.length === 2) {
      dragRef.current.active = false;
      pinchRef.current = {
        active: true,
        startDist: getTouchDistance(e.touches),
        startZoom: zoom,
      };
      setIsDragging(true);
      return;
    }
    if (e.touches.length === 1) {
      pinchRef.current.active = false;
      dragRef.current = {
        active: true,
        moved: false,
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        originX: pan.x,
        originY: pan.y,
      };
      setIsDragging(true);
    }
  }

  function handleTouchMove(e) {
    if (e.touches.length === 2 && pinchRef.current.active) {
      const dist = getTouchDistance(e.touches);
      if (pinchRef.current.startDist > 0) {
        const nextZoom =
          pinchRef.current.startZoom * (dist / pinchRef.current.startDist);
        setZoom(clampZoom(nextZoom));
      }
      dragRef.current.moved = true;
      return;
    }
    if (e.touches.length === 1 && dragRef.current.active) {
      const dx = e.touches[0].clientX - dragRef.current.startX;
      const dy = e.touches[0].clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > DRAG_THRESHOLD) {
        dragRef.current.moved = true;
      }
      setPan({ x: dragRef.current.originX + dx, y: dragRef.current.originY + dy });
    }
  }

  function handleTouchEnd() {
    pinchRef.current.active = false;
    dragRef.current.active = false;
    setIsDragging(false);
  }

  function handleWheel(e) {
    e.preventDefault();
    const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
    setZoom((z) => clampZoom(z + delta));
  }

  function handleNodeClick(node) {
    if (dragRef.current.moved || node.depth === 0 || disabled) return;
    onExploreConcept(node.name);
  }

  return (
    <aside
      className={`graph-sidebar ${collapsed ? "collapsed" : ""} ${
        mobileOpen ? "mobile-open" : ""
      }`}
    >
      <div className="graph-header">
        <button
          type="button"
          className="collapse-btn light desktop-only"
          onClick={onToggleCollapse}
          title={collapsed ? "Expand concept map" : "Collapse concept map"}
          aria-label={collapsed ? "Expand concept map" : "Collapse concept map"}
        >
          {collapsed ? "‹" : "›"}
        </button>
        {(!collapsed || mobileOpen) && <span className="graph-title">Concept Map</span>}
        <button
          type="button"
          className="collapse-btn light mobile-only mobile-close-right"
          onClick={onCloseMobile}
          aria-label="Close concept map"
        >
          ×
        </button>
      </div>

      {(!collapsed || mobileOpen) && (
        <div className="graph-body">
          {!topic ? (
            <p className="graph-empty">
              Start or open a chat to see its topic and branching concepts grow here.
            </p>
          ) : (
            <>
              <div className="graph-controls" role="toolbar" aria-label="Zoom controls">
                <button
                  type="button"
                  className="graph-ctrl-btn"
                  onClick={zoomOut}
                  disabled={zoom <= MIN_ZOOM}
                  aria-label="Zoom out"
                  title="Zoom out"
                >
                  −
                </button>
                <span className="graph-zoom-label">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  className="graph-ctrl-btn"
                  onClick={zoomIn}
                  disabled={zoom >= MAX_ZOOM}
                  aria-label="Zoom in"
                  title="Zoom in"
                >
                  +
                </button>
                <button
                  type="button"
                  className="graph-ctrl-btn reset"
                  onClick={resetView}
                  aria-label="Reset zoom and position"
                  title="Reset view"
                >
                  Reset
                </button>
              </div>

              <div
                className={`graph-viewport ${isDragging ? "dragging" : ""}`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={handleTouchEnd}
                onWheel={handleWheel}
              >
                <svg
                  viewBox="0 0 420 420"
                  className="concept-svg"
                  role="img"
                  aria-label={`Branching concept map for ${topic}`}
                >
                  <g
                    transform={`translate(${pan.x}, ${pan.y}) translate(210, 210) scale(${zoom}) translate(-210, -210)`}
                  >
                    {edges.map((edge, idx) => (
                      <line
                        key={`edge-${idx}`}
                        x1={edge.from.x}
                        y1={edge.from.y}
                        x2={edge.to.x}
                        y2={edge.to.y}
                        className={`graph-edge depth-${edge.depth}`}
                      />
                    ))}

                    {nodes.map((node) => {
                      const isRoot = node.depth === 0;
                      const radius = isRoot ? 38 : node.depth === 1 ? 30 : 23;
                      const maxChars = isRoot ? 12 : node.depth === 1 ? 11 : 9;
                      const lines = wrapLabel(node.name, maxChars);

                      return (
                        <g
                          key={node.id}
                          className={
                            isRoot
                              ? "graph-center-node"
                              : `graph-node depth-${node.depth} ${
                                  node.explored ? "explored" : ""
                                } ${disabled ? "disabled" : ""}`
                          }
                          onClick={() => handleNodeClick(node)}
                        >
                          <title>
                            {node.name}
                            {node.whyItMatters ? ` — ${node.whyItMatters}` : ""}
                          </title>
                          <circle cx={node.x} cy={node.y} r={radius} />
                          <text
                            x={node.x}
                            y={node.y}
                            textAnchor="middle"
                            dominantBaseline="central"
                          >
                            {lines.map((line, i) => (
                              <tspan
                                key={i}
                                x={node.x}
                                dy={lines.length === 1 ? 0 : i === 0 ? -5.5 : 11}
                              >
                                {line}
                              </tspan>
                            ))}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>
              </div>

              {branchCount === 0 ? (
                <p className="graph-hint">Related concepts will branch out around this topic.</p>
              ) : (
                <p className="graph-hint">
                  Drag to pan, pinch or use + / − to zoom, tap a circle to branch.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
}
