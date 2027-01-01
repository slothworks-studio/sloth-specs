import React from 'react';
import {
  BoxSelect,
  ChevronDown,
  CreditCard,
  Heading,
  Image,
  List,
  Menu,
  MousePointerClick,
  PanelTop,
  Square,
  TextCursorInput,
  ToggleRight,
} from 'lucide-react';
import type { ControlType, WireframeBlock } from '../../model/types';

export const CONTROL_ICONS: Record<ControlType, React.FC<{ className?: string }>> = {
  heading: Heading,
  button: Square,
  input: TextCursorInput,
  select: ChevronDown,
  toggle: ToggleRight,
  list: List,
  card: CreditCard,
  nav: Menu,
  tabs: PanelTop,
  media: Image,
  hotspot: MousePointerClick,
  slot: BoxSelect,
};

const CONTROL_COLORS: Record<ControlType, string> = {
  heading: 'border-slate-400/70 bg-slate-500/10',
  button: 'border-sky-500/80 bg-sky-500/18',
  input: 'border-slate-400/80 bg-white/60 dark:bg-slate-900/70',
  select: 'border-slate-400/80 bg-white/60 dark:bg-slate-900/70',
  toggle: 'border-emerald-500/70 bg-emerald-500/12',
  list: 'border-indigo-400/70 bg-indigo-500/10',
  card: 'border-slate-400/70 bg-slate-500/12',
  nav: 'border-cyan-500/70 bg-cyan-500/10',
  tabs: 'border-violet-400/70 bg-violet-500/12',
  media: 'border-amber-400/70 bg-amber-500/10',
  hotspot: 'border-amber-500 border-dashed bg-amber-500/15',
  slot: 'border-slate-400 border-dashed bg-slate-500/8',
};

interface BlockVisualProps {
  block: WireframeBlock;
  compact?: boolean;
  highlightHotspot?: boolean;
}

export const BlockVisual: React.FC<BlockVisualProps> = ({
  block,
  compact = false,
  highlightHotspot = false,
}) => {
  const Icon = CONTROL_ICONS[block.controlType];
  const hasAction = Boolean(block.action);
  const schemaBadge = block.schemaId
    ? block.schemaProp
      ? `${block.schemaId}.${block.schemaProp}`
      : block.schemaId
    : null;

  return (
    <div
      className={`w-full h-full border rounded flex flex-col justify-between p-1 overflow-hidden ${CONTROL_COLORS[block.controlType]} ${
        highlightHotspot && hasAction ? 'ring-2 ring-amber-400/90 ring-inset' : ''
      }`}
    >
      <div className="flex items-center gap-1 min-w-0">
        <Icon className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0 opacity-75`} />
        <span
          className={`truncate font-medium leading-tight ${
            block.controlType === 'heading'
              ? compact
                ? 'text-[10px] font-bold'
                : 'text-xs font-bold'
              : compact
                ? 'text-[9px]'
                : 'text-[11px]'
          }`}
        >
          {block.label || block.controlType}
        </span>
        {hasAction && (
          <span
            className="ml-auto w-2 h-2 rounded-full bg-amber-400 shrink-0"
            title={`Action: ${block.action!.type}`}
          />
        )}
      </div>

      {/* Simple coarse wireframe hint */}
      {!compact && block.controlType === 'list' && (
        <div className="flex-1 flex flex-col justify-center gap-1 px-0.5 my-1 opacity-40">
          <div className="h-[1px] bg-current" />
          <div className="h-[1px] bg-current" />
          <div className="h-[1px] bg-current" />
        </div>
      )}
      {!compact && block.controlType === 'media' && (
        <div className="flex-1 border border-current/25 rounded-sm my-0.5 opacity-45 flex items-center justify-center text-[9px] font-mono">
          MEDIA
        </div>
      )}
      {!compact && block.controlType === 'tabs' && (
        <div className="flex gap-1 mt-0.5 opacity-60">
          <span className="h-1.5 flex-1 rounded-sm bg-cyan-400" />
          <span className="h-1.5 flex-1 rounded-sm bg-current/30" />
          <span className="h-1.5 flex-1 rounded-sm bg-current/30" />
        </div>
      )}

      {block.controlType === 'slot' && block.slotComponentId && (
        <div className="my-0.5 px-1 py-0.5 rounded bg-indigo-500/15 border border-indigo-400/40 text-[9px] font-mono text-indigo-700 dark:text-indigo-200 truncate text-center">
          ↳ {block.slotComponentId}
        </div>
      )}

      {(schemaBadge || (hasAction && !compact)) && (
        <div className="flex items-center justify-between gap-1 text-[9px] font-mono opacity-80 leading-none truncate">
          {schemaBadge ? <span className="truncate text-cyan-700 dark:text-cyan-300">{schemaBadge}</span> : <span />}
          {!compact && block.action && (
            <span className="truncate text-amber-700 dark:text-amber-300">
              {block.action.type === 'load_component'
                ? `→${block.action.componentId}`
                : block.action.type === 'switch_shell'
                  ? `⇒${block.action.targetShellId}`
                  : block.action.type === 'open_modal'
                    ? `⬚${block.action.componentId}`
                    : `⚡${block.action.resourceRef}`}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
