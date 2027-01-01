import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  LayoutGrid,
  Maximize2,
  Minus,
  Plus,
  Search,
} from 'lucide-react';
import type { SlothSpecsProject } from '../../model/types';
import {
  ALL_GRAPH_KINDS,
  buildSystemGraph,
  computeGraphLayout,
  DEFAULT_SYSTEM_GRAPH_KINDS,
  GRAPH_KIND_META,
  type GraphNode,
  type GraphNodeKind,
} from '../../engine/graphLayout';
import { useProjectStore } from '../../store/ProjectStoreContext';

interface InteractiveGraphProps {
  project: SlothSpecsProject;
  initialKinds: GraphNodeKind[];
  presetMode?: 'system' | 'module';
  showFilters?: boolean;
  title?: string;
  onOpenFullGraph?: () => void;
  onEditNode?: (nodeId: string) => void;
}

interface Viewport {
  x: number;
  y: number;
  scale: number;
}

const MIN_SCALE = 0.25;
const MAX_SCALE = 2.5;
const USAGE_KINDS: GraphNodeKind[] = ['schema', 'feature', 'requirement', 'component', 'resource'];
const MODULE_OWNED_KINDS: GraphNodeKind[] = ['module', 'feature', 'shell', 'component', 'resource'];

function clampScale(s: number): number {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, s));
}

function truncateSvg(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`;
}

export const InteractiveGraph: React.FC<InteractiveGraphProps> = ({
  project,
  initialKinds,
  presetMode = 'system',
  showFilters = true,
  title,
  onOpenFullGraph,
  onEditNode,
}) => {
  const { jumpToEntity, theme } = useProjectStore();
  const handleEdit = onEditNode ?? jumpToEntity;
  const [visibleKinds, setVisibleKinds] = useState<GraphNodeKind[]>(initialKinds);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, scale: 1 });
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({ w: 800, h: 520 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const didAutoFitRef = useRef(false);

  // Pointer interaction refs (pan, node drag, pinch zoom)
  const activePointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panStartRef = useRef<{ px: number; py: number; vx: number; vy: number } | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    scale: number;
    midX: number;
    midY: number;
    vx: number;
    vy: number;
  } | null>(null);
  const nodeDragRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const built = useMemo(
    () => buildSystemGraph(project, { visibleKinds, query }),
    [project, visibleKinds, query],
  );

  const layout = useMemo(
    () =>
      computeGraphLayout(built.nodes, built.edges, {
        mode:
          visibleKinds.length === 1 && visibleKinds[0] === 'schema'
            ? 'schema'
            : visibleKinds.length === 1 && visibleKinds[0] === 'module'
              ? 'module'
              : 'system',
      }),
    [built.nodes, built.edges, visibleKinds],
  );

  // Merge manual node overrides over computed layout
  const renderedNodes: GraphNode[] = useMemo(
    () =>
      layout.nodes.map((n) => {
        const override = positions[n.id];
        return override ? { ...n, x: override.x, y: override.y } : n;
      }),
    [layout.nodes, positions],
  );

  const nodeMap = useMemo(
    () => new Map(renderedNodes.map((n) => [n.id, n])),
    [renderedNodes],
  );

  const fitBounds = useCallback(
    (size = containerSize) => {
      const b = layout.bounds;
      if (size.w <= 0 || size.h <= 0 || b.width <= 0 || b.height <= 0) return;
      const pad = 28;
      const sx = (size.w - pad * 2) / b.width;
      const sy = (size.h - pad * 2) / b.height;
      const scale = clampScale(Math.min(1.15, Math.min(sx, sy)));
      const x = (size.w - b.width * scale) / 2 - b.minX * scale;
      const y = (size.h - b.height * scale) / 2 - b.minY * scale;
      setViewport({ x, y, scale });
    },
    [layout.bounds, containerSize],
  );

  // Measure container via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ w: rect.width, h: rect.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-fit once container has measured
  useEffect(() => {
    if (!didAutoFitRef.current && containerSize.w > 100 && containerSize.h > 100) {
      didAutoFitRef.current = true;
      fitBounds(containerSize);
    }
  }, [containerSize, fitBounds]);

  // Refit when filter presets change
  const applyPreset = (kinds: GraphNodeKind[]) => {
    setVisibleKinds(kinds);
    setPositions({});
    setSelectedId(null);
    didAutoFitRef.current = false;
  };

  const toggleKind = (kind: GraphNodeKind) => {
    setVisibleKinds((prev) => {
      if (prev.includes(kind)) {
        if (prev.length === 1) return prev; // keep at least 1 kind active
        return prev.filter((k) => k !== kind);
      }
      return [...prev, kind];
    });
    setPositions({});
    didAutoFitRef.current = false;
  };

  const handleAutoLayout = () => {
    setPositions({});
    // Use next frame so layout.bounds reflects cleared overrides
    window.requestAnimationFrame(() => fitBounds());
  };

  const zoomAtCenter = (factor: number) => {
    setViewport((vp) => {
      const nextScale = clampScale(vp.scale * factor);
      const cx = containerSize.w / 2;
      const cy = containerSize.h / 2;
      const wx = (cx - vp.x) / vp.scale;
      const wy = (cy - vp.y) / vp.scale;
      return { scale: nextScale, x: cx - wx * nextScale, y: cy - wy * nextScale };
    });
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setViewport((vp) => {
      const nextScale = clampScale(vp.scale * factor);
      const wx = (mx - vp.x) / vp.scale;
      const wy = (my - vp.y) / vp.scale;
      return { scale: nextScale, x: mx - wx * nextScale, y: my - wy * nextScale };
    });
  };

  const startPinchIfNeeded = () => {
    if (activePointers.current.size !== 2) return;
    const pts = Array.from(activePointers.current.values());
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    const rect = svgRef.current?.getBoundingClientRect();
    const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left ?? 0);
    const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top ?? 0);
    pinchStartRef.current = {
      dist: Math.max(10, Math.hypot(dx, dy)),
      scale: viewport.scale,
      midX,
      midY,
      vx: viewport.x,
      vy: viewport.y,
    };
    panStartRef.current = null;
    nodeDragRef.current = null;
  };

  const handleBgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.current.size === 2) {
      startPinchIfNeeded();
      return;
    }
    panStartRef.current = {
      px: e.clientX,
      py: e.clientY,
      vx: viewport.x,
      vy: viewport.y,
    };
  };

  const handleNodePointerDown = (e: React.PointerEvent<SVGGElement>, node: GraphNode) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.current.size === 2) {
      startPinchIfNeeded();
      return;
    }
    nodeDragRef.current = {
      id: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: node.x,
      origY: node.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!activePointers.current.has(e.pointerId)) return;
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointers.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const rect = svgRef.current?.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left ?? 0);
      const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top ?? 0);
      const start = pinchStartRef.current;
      const nextScale = clampScale((dist / start.dist) * start.scale);
      const wx = (start.midX - start.vx) / start.scale;
      const wy = (start.midY - start.vy) / start.scale;
      setViewport({
        scale: nextScale,
        x: midX - wx * nextScale,
        y: midY - wy * nextScale,
      });
      return;
    }

    if (nodeDragRef.current) {
      const d = nodeDragRef.current;
      const rawDx = e.clientX - d.startClientX;
      const rawDy = e.clientY - d.startClientY;
      if (!d.moved && Math.hypot(rawDx, rawDy) > 5) {
        d.moved = true;
      }
      if (d.moved) {
        setPositions((prev) => ({
          ...prev,
          [d.id]: {
            x: Math.round(d.origX + rawDx / viewport.scale),
            y: Math.round(d.origY + rawDy / viewport.scale),
          },
        }));
      }
      return;
    }

    if (panStartRef.current) {
      const p = panStartRef.current;
      setViewport((vp) => ({
        ...vp,
        x: p.vx + (e.clientX - p.px),
        y: p.vy + (e.clientY - p.py),
      }));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointers.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (nodeDragRef.current && !nodeDragRef.current.moved) {
      setSelectedId(nodeDragRef.current.id);
    } else if (panStartRef.current && activePointers.current.size === 0) {
      const dx = Math.abs(e.clientX - panStartRef.current.px);
      const dy = Math.abs(e.clientY - panStartRef.current.py);
      if (dx < 4 && dy < 4) setSelectedId(null);
    }
    if (activePointers.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (activePointers.current.size === 0) {
      panStartRef.current = null;
      nodeDragRef.current = null;
    }
  };

  // Connected neighbor highlighting when a node is selected
  const connectedSet = useMemo(() => {
    if (!selectedId) return null;
    const set = new Set<string>([selectedId]);
    for (const e of layout.edges) {
      if (e.fromId === selectedId || e.toId === selectedId) {
        set.add(e.fromId);
        set.add(e.toId);
      }
    }
    return set;
  }, [selectedId, layout.edges]);

  const selectedNode = selectedId ? nodeMap.get(selectedId) ?? null : null;

  const isDark = theme === 'dark';
  const nodeBg = isDark ? '#0f172a' : '#ffffff';
  const titleFill = isDark ? '#f1f5f9' : '#0f172a';
  const mutedFill = isDark ? '#94a3b8' : '#475569';
  const edgeBase = isDark ? '#64748b' : '#94a3b8';
  const edgeLabelBg = isDark ? '#0b1120' : '#f8fafc';

  const sameSet = (a: GraphNodeKind[], b: GraphNodeKind[]) =>
    a.length === b.length && a.every((k) => b.includes(k));

  return (
    <div className="flex flex-col h-full min-h-[460px] qs-panel rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="shrink-0 p-2.5 sm:p-3 border-b qs-border-subtle space-y-2 qs-surface-2/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {title && <h3 className="text-xs sm:text-sm font-semibold truncate">{title}</h3>}
            {showFilters && (
              <div className="inline-flex rounded-lg border qs-border overflow-hidden text-[11px] flex-wrap">
                {presetMode === 'module' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => applyPreset(['module'])}
                      className={`px-2 py-1 cursor-pointer ${
                        sameSet(visibleKinds, ['module'])
                          ? 'bg-cyan-600 text-white font-semibold'
                          : 'qs-surface-2 qs-muted hover:opacity-90'
                      }`}
                    >
                      Modules Only
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(MODULE_OWNED_KINDS)}
                      className={`px-2 py-1 cursor-pointer ${
                        sameSet(visibleKinds, MODULE_OWNED_KINDS)
                          ? 'bg-cyan-600 text-white font-semibold'
                          : 'qs-surface-2 qs-muted hover:opacity-90'
                      }`}
                    >
                      Modules + Owned
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(DEFAULT_SYSTEM_GRAPH_KINDS)}
                      className={`px-2 py-1 cursor-pointer ${
                        sameSet(visibleKinds, DEFAULT_SYSTEM_GRAPH_KINDS)
                          ? 'bg-cyan-600 text-white font-semibold'
                          : 'qs-surface-2 qs-muted hover:opacity-90'
                      }`}
                    >
                      All
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => applyPreset(['schema'])}
                      className={`px-2 py-1 cursor-pointer ${
                        sameSet(visibleKinds, ['schema'])
                          ? 'bg-cyan-600 text-white font-semibold'
                          : 'qs-surface-2 qs-muted hover:opacity-90'
                      }`}
                    >
                      Schemas Only
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(USAGE_KINDS)}
                      className={`px-2 py-1 cursor-pointer ${
                        sameSet(visibleKinds, USAGE_KINDS)
                          ? 'bg-cyan-600 text-white font-semibold'
                          : 'qs-surface-2 qs-muted hover:opacity-90'
                      }`}
                    >
                      Schemas + Usage
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(DEFAULT_SYSTEM_GRAPH_KINDS)}
                      className={`px-2 py-1 cursor-pointer ${
                        sameSet(visibleKinds, DEFAULT_SYSTEM_GRAPH_KINDS)
                          ? 'bg-cyan-600 text-white font-semibold'
                          : 'qs-surface-2 qs-muted hover:opacity-90'
                      }`}
                    >
                      Architecture
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(ALL_GRAPH_KINDS)}
                      className={`px-2 py-1 cursor-pointer ${
                        sameSet(visibleKinds, ALL_GRAPH_KINDS)
                          ? 'bg-cyan-600 text-white font-semibold'
                          : 'qs-surface-2 qs-muted hover:opacity-90'
                      }`}
                    >
                      All (+ Design)
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative w-36 sm:w-44">
              <Search className="w-3.5 h-3.5 qs-muted absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Filter nodes..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="qs-input !pl-7 !py-1 !text-xs"
              />
            </div>

            <div className="inline-flex items-center rounded-lg border qs-border overflow-hidden">
              <button
                type="button"
                onClick={() => zoomAtCenter(1 / 1.2)}
                className="px-2 py-1 qs-surface-2 hover:bg-cyan-500/20 cursor-pointer"
                aria-label="Zoom Out"
                title="Zoom Out"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-[11px] font-mono qs-muted min-w-[44px] text-center">
                {Math.round(viewport.scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => zoomAtCenter(1.2)}
                className="px-2 py-1 qs-surface-2 hover:bg-cyan-500/20 cursor-pointer"
                aria-label="Zoom In"
                title="Zoom In"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => fitBounds()}
              className="qs-btn !py-1 !px-2 !text-xs"
              title="Fit graph to view"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Fit</span>
            </button>
            <button
              type="button"
              onClick={handleAutoLayout}
              className="qs-btn !py-1 !px-2 !text-xs"
              title="Recompute automatic layered layout"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Auto-Layout</span>
            </button>
            {onOpenFullGraph && (
              <button
                type="button"
                onClick={onOpenFullGraph}
                className="qs-btn !py-1 !px-2 !text-xs border-cyan-500/40 text-cyan-600 dark:text-cyan-300"
              >
                Full System Graph
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Node-type filter chips */}
        {showFilters && (
          <div className="flex flex-wrap items-center gap-1.5">
            {ALL_GRAPH_KINDS.map((kind) => {
              const meta = GRAPH_KIND_META[kind];
              const active = visibleKinds.includes(kind);
              const count = built.countsByKind[kind];
              return (
                <button
                  key={kind}
                  type="button"
                  data-graph-filter={kind}
                  onClick={() => toggleKind(kind)}
                  style={{
                    borderColor: active ? meta.stroke : undefined,
                    background: active ? meta.badgeBg : undefined,
                  }}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] border cursor-pointer transition-opacity ${
                    active ? 'font-medium' : 'qs-border qs-muted opacity-60 hover:opacity-100'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: meta.stroke }}
                  />
                  <span>{meta.plural}</span>
                  <span className="font-mono text-[10px] opacity-75">{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive Pan/Zoom SVG Canvas */}
      <div
        ref={containerRef}
        className="relative flex-1 min-h-[380px] qs-blueprint-bg overflow-hidden"
      >
        {renderedNodes.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm qs-muted p-6 text-center">
            No items match the current node filters or search query.
          </div>
        ) : (
          <svg
            ref={svgRef}
            data-testid="interactive-graph-svg"
            onWheel={handleWheel}
            onPointerDown={handleBgPointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ touchAction: 'none', userSelect: 'none' }}
            className="w-full h-full cursor-grab active:cursor-grabbing block"
          >
            <defs>
              <marker
                id="qs-graph-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill={edgeBase} />
              </marker>
              <marker
                id="qs-graph-arrow-active"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee" />
              </marker>
            </defs>

            <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
              {/* Edges */}
              {layout.edges.map((edge) => {
                const from = nodeMap.get(edge.fromId);
                const to = nodeMap.get(edge.toId);
                if (!from || !to) return null;

                const isHighlighted =
                  selectedId !== null &&
                  (edge.fromId === selectedId || edge.toId === selectedId);
                const dimmed = selectedId !== null && !isHighlighted;
                const strokeColor = isHighlighted ? '#22d3ee' : edgeBase;

                if (edge.isSelfLoop) {
                  const sx = from.x + from.w - 18;
                  const sy = from.y;
                  const d = `M ${sx} ${sy} C ${sx} ${sy - 46}, ${sx + 58} ${sy - 46}, ${from.x + from.w} ${sy + 18}`;
                  return (
                    <g key={edge.id} opacity={dimmed ? 0.2 : 1}>
                      <path
                        d={d}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isHighlighted ? 2.2 : 1.4}
                        markerEnd={isHighlighted ? 'url(#qs-graph-arrow-active)' : 'url(#qs-graph-arrow)'}
                      />
                      {edge.label && (
                        <text
                          x={sx + 26}
                          y={sy - 30}
                          textAnchor="middle"
                          fontSize="10"
                          fontFamily="ui-monospace, monospace"
                          fill={mutedFill}
                        >
                          {truncateSvg(edge.label, 18)}
                        </text>
                      )}
                    </g>
                  );
                }

                // Choose left-to-right or right-to-left anchor cleanly
                const goRight = to.x >= from.x;
                const x1 = goRight ? from.x + from.w : from.x;
                const y1 = from.y + from.h / 2;
                const x2 = goRight ? to.x : to.x + to.w;
                const y2 = to.y + to.h / 2;
                const bend = Math.max(40, Math.abs(x2 - x1) * 0.45);
                const c1x = goRight ? x1 + bend : x1 - bend;
                const c2x = goRight ? x2 - bend : x2 + bend;
                const d = `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`;
                const lx = (x1 + x2) / 2;
                const ly = (y1 + y2) / 2;

                return (
                  <g key={edge.id} opacity={dimmed ? 0.16 : 0.92}>
                    <path
                      d={d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isHighlighted ? 2.2 : 1.35}
                      markerEnd={isHighlighted ? 'url(#qs-graph-arrow-active)' : 'url(#qs-graph-arrow)'}
                    />
                    {edge.label && (
                      <g transform={`translate(${lx} ${ly})`}>
                        <rect
                          x={-Math.min(72, edge.label.length * 3.4 + 6)}
                          y={-9}
                          width={Math.min(144, edge.label.length * 6.8 + 12)}
                          height={16}
                          rx={4}
                          fill={edgeLabelBg}
                          fillOpacity={0.92}
                        />
                        <text
                          y={3}
                          textAnchor="middle"
                          fontSize="9.5"
                          fontFamily="ui-monospace, monospace"
                          fill={isHighlighted ? '#22d3ee' : mutedFill}
                        >
                          {truncateSvg(edge.label, 20)}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Nodes */}
              {renderedNodes.map((node) => {
                const meta = GRAPH_KIND_META[node.kind];
                const isSelected = selectedId === node.id;
                const dimmed = connectedSet !== null && !connectedSet.has(node.id);
                const headerH = 22;

                return (
                  <g
                    key={node.id}
                    data-graph-node={node.id}
                    transform={`translate(${node.x} ${node.y})`}
                    opacity={dimmed ? 0.25 : 1}
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleEdit(node.id);
                    }}
                    className="cursor-pointer"
                  >
                    <rect
                      width={node.w}
                      height={node.h}
                      rx={8}
                      fill={nodeBg}
                      stroke={isSelected ? '#22d3ee' : meta.stroke}
                      strokeWidth={isSelected ? 2.5 : 1.4}
                    />
                    <rect
                      width={node.w}
                      height={headerH}
                      rx={8}
                      fill={meta.fill}
                    />
                    {/* Flatten bottom corners of header strip */}
                    <rect
                      y={headerH - 8}
                      width={node.w}
                      height={8}
                      fill={meta.fill}
                    />
                    <text
                      x={10}
                      y={14}
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="ui-monospace, monospace"
                      fill={meta.text}
                    >
                      {meta.label} · {node.id}
                    </text>

                    {/* Clickable Edit link pill inside node header */}
                    <g
                      data-graph-edit={node.id}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleEdit(node.id);
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        x={node.w - 48}
                        y={3}
                        width={42}
                        height={16}
                        rx={4}
                        fill={meta.badgeBg}
                        stroke={meta.stroke}
                        strokeOpacity={0.5}
                        strokeWidth={0.8}
                      />
                      <text
                        x={node.w - 27}
                        y={14}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight="600"
                        fill={titleFill}
                      >
                        Edit ↗
                      </text>
                    </g>

                    {/* Node human title */}
                    <text
                      x={10}
                      y={38}
                      fontSize="12"
                      fontWeight="600"
                      fill={titleFill}
                    >
                      {truncateSvg(node.title, 28)}
                    </text>

                    {node.subtitle && (
                      <text x={10} y={51} fontSize="10" fill={mutedFill}>
                        {truncateSvg(node.subtitle, 32)}
                      </text>
                    )}

                    {/* Compact property lines for Schema nodes */}
                    {node.detailLines && node.detailLines.length > 0 && (
                      <g>
                        <line
                          x1={8}
                          y1={58}
                          x2={node.w - 8}
                          y2={58}
                          stroke={meta.stroke}
                          strokeOpacity={0.25}
                          strokeWidth={1}
                        />
                        {node.detailLines.map((line, i) => (
                          <text
                            key={i}
                            x={10}
                            y={72 + i * 15}
                            fontSize="10"
                            fontFamily="ui-monospace, monospace"
                            fill={mutedFill}
                          >
                            {truncateSvg(line, 30)}
                          </text>
                        ))}
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {/* Selected node quick-action pill */}
        {selectedNode && (
          <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-lg border qs-border qs-panel shadow-xl px-3 py-1.5 text-xs">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ background: GRAPH_KIND_META[selectedNode.kind].stroke }}
            />
            <span className="font-semibold max-w-[200px] truncate">{selectedNode.title}</span>
            <span className="font-mono text-[10px] qs-muted">{selectedNode.id}</span>
            <button
              type="button"
              onClick={() => handleEdit(selectedNode.id)}
              className="qs-btn qs-btn-primary !py-0.5 !px-2 !text-[11px]"
            >
              Open Editor
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Compact hint & counts */}
        <div className="absolute bottom-3 right-3 hidden sm:flex items-center gap-2 rounded-md border qs-border-subtle qs-panel/90 px-2.5 py-1 text-[10px] font-mono qs-muted pointer-events-none">
          <span>
            {renderedNodes.length} nodes · {layout.edges.length} links
          </span>
          <span>•</span>
          <span>Drag to pan · Pinch/Scroll to zoom · Drag node to reposition</span>
        </div>
      </div>
    </div>
  );
};
