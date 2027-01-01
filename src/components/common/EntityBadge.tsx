import React from 'react';
import { getEntityKindFromId } from '../../engine/traceability';
import type { EntityKind } from '../../engine/traceabilityTypes';
import { useOptionalTraceIndex } from '../../store/ProjectStoreContext';

const KIND_STYLES: Record<EntityKind, string> = {
  schema:
    'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/35 hover:bg-cyan-500/25',
  resource:
    'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35 hover:bg-amber-500/25',
  resource_fn:
    'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35 hover:bg-amber-500/25',
  role:
    'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/35 hover:bg-violet-500/25',
  feature:
    'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25',
  requirement:
    'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20',
  shell:
    'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35 hover:bg-sky-500/25',
  area:
    'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30 hover:bg-sky-500/20',
  component:
    'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/35 hover:bg-indigo-500/25',
  module:
    'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35 hover:bg-rose-500/25',
  adr:
    'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/35 hover:bg-slate-500/25',
  color:
    'bg-pink-500/15 text-pink-700 dark:text-pink-300 border-pink-500/35 hover:bg-pink-500/25',
  token:
    'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/35 hover:bg-teal-500/25',
  design_rule:
    'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35 hover:bg-orange-500/25',
  asset:
    'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/35 hover:bg-fuchsia-500/25',
  page:
    'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/35 hover:bg-teal-500/25',
  script:
    'bg-lime-500/15 text-lime-700 dark:text-lime-300 border-lime-500/35 hover:bg-lime-500/25',
  unknown:
    'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30',
};

const BROKEN_STYLE =
  'bg-red-500/20 text-red-700 dark:text-red-300 border-red-500/60 hover:bg-red-500/30';

export interface EntityBadgeProps {
  id: string;
  label?: string;
  broken?: boolean;
  onClick?: () => void;
  title?: string;
  size?: 'xs' | 'sm';
  prefix?: string;
  idOnly?: boolean;
  className?: string;
}

export const EntityBadge: React.FC<EntityBadgeProps> = ({
  id,
  label,
  broken = false,
  onClick,
  title,
  size = 'xs',
  prefix = '',
  idOnly = false,
  className = '',
}) => {
  const traceIndex = useOptionalTraceIndex();
  const kind = getEntityKindFromId(id);
  const info = traceIndex?.entityMap.get(id);
  const cls = broken ? BROKEN_STYLE : KIND_STYLES[kind];
  const sizeCls = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-1.5 py-0.5 text-[11px]';

  let humanTitle: string | undefined;
  let codeTag = `${prefix}${id}`;

  if (!idOnly && !broken) {
    if (kind === 'resource_fn') {
      const parentId = info?.parentId ?? id.split('.')[0];
      const fnName = id.includes('.') ? id.split('.').slice(1).join('.') : '';
      const parentTitle = traceIndex?.entityMap.get(parentId)?.title;
      if (prefix === '@') {
        humanTitle = label ?? parentTitle;
        codeTag = `${prefix}${id}`;
      } else {
        humanTitle =
          label ??
          (parentTitle && fnName ? `${parentTitle} · ${fnName}()` : info?.title);
        codeTag = parentId;
      }
    } else if (kind === 'requirement') {
      humanTitle = label;
    } else {
      humanTitle = label ?? info?.title;
    }
  }

  const tooltip =
    title ??
    (broken
      ? `Broken reference: ${id}`
      : info
        ? `${id} — ${info.title}`
        : id);

  const content = (
    <>
      {humanTitle ? (
        <span className="font-sans font-medium truncate min-w-0">{humanTitle}</span>
      ) : null}
      <span
        className={`font-mono whitespace-nowrap shrink-0 ${
          humanTitle ? 'text-[10px] opacity-70' : 'font-semibold tracking-tight'
        }`}
      >
        {codeTag}
      </span>
    </>
  );

  const sharedCls = `inline-flex items-center gap-1.5 rounded border max-w-full min-w-0 overflow-hidden leading-tight align-middle ${sizeCls} ${cls} ${className}`;

  if (onClick) {
    return (
      <button
        type="button"
        data-entity-badge={id}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        title={tooltip}
        className={`${sharedCls} transition-colors cursor-pointer`}
      >
        {content}
      </button>
    );
  }

  return (
    <span data-entity-badge={id} title={tooltip} className={sharedCls}>
      {content}
    </span>
  );
};
