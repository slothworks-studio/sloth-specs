import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { splitTextWithMentions } from '../../engine/traceability';
import { useProjectStore } from '../../store/ProjectStoreContext';
import { EntityBadge } from './EntityBadge';

export const MentionText: React.FC<{ text: string; className?: string }> = ({
  text,
  className = '',
}) => {
  const { traceIndex, jumpToEntity } = useProjectStore();
  const segments = useMemo(() => splitTextWithMentions(text), [text]);

  if (!text) return null;
  return (
    <span className={`whitespace-pre-wrap break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'mention' && seg.id) {
          const info = traceIndex.entityMap.get(seg.id);
          return (
            <span key={`${seg.id}-${idx}`} className="inline-block align-baseline mx-0.5 max-w-full">
              <EntityBadge
                id={seg.id}
                prefix="@"
                broken={!info}
                title={info ? `${info.id} — ${info.title}` : `Broken reference: ${seg.id}`}
                onClick={info ? () => jumpToEntity(seg.id!) : undefined}
              />
            </span>
          );
        }
        return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
      })}
    </span>
  );
};

function useAutoGrow(ref: React.RefObject<HTMLTextAreaElement | null>, value: string) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [ref, value]);
}

export interface AutoGrowTextareaProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  ariaLabel?: string;
  minRows?: number;
  autoFocus?: boolean;
}

export const AutoGrowTextarea: React.FC<AutoGrowTextareaProps> = ({
  value,
  onChange,
  placeholder,
  className = '',
  id,
  ariaLabel,
  minRows = 4,
  autoFocus,
}) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useAutoGrow(ref, value);

  return (
    <textarea
      ref={ref}
      id={id}
      aria-label={ariaLabel}
      rows={minRows}
      autoFocus={autoFocus}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`qs-input overflow-hidden resize-none leading-relaxed ${className}`}
    />
  );
};

interface MentionState {
  start: number;
  end: number;
  query: string;
}

function detectMentionTrigger(text: string, cursor: number): MentionState | null {
  const before = text.slice(0, cursor);
  const atIndex = before.lastIndexOf('@');
  if (atIndex === -1) return null;
  if (atIndex > 0 && /[A-Za-z0-9]/.test(before[atIndex - 1])) return null;
  const query = before.slice(atIndex + 1);
  if (/\s/.test(query)) return null;
  return { start: atIndex, end: cursor, query };
}

interface SharedMentionProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  ariaLabel?: string;
  showChipPreview?: boolean;
  autoFocus?: boolean;
}

function useMentionAutocomplete(value: string, onChange: (next: string) => void) {
  const { traceIndex, jumpToEntity } = useProjectStore();
  const [mention, setMention] = useState<MentionState | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const candidates = useMemo(() => {
    const all = Array.from(traceIndex.entityMap.values()).filter((e) => e.kind !== 'area' || e.id.includes('/'));
    if (!mention) return [];
    const q = mention.query.toLowerCase();
    return all
      .filter(
        (e) =>
          !q ||
          e.id.toLowerCase().includes(q) ||
          e.title.toLowerCase().includes(q) ||
          e.kind.toLowerCase().includes(q),
      )
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, 12);
  }, [traceIndex, mention]);

  const mentionChips = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ id: string; broken: boolean; title: string }> = [];
    for (const seg of splitTextWithMentions(value)) {
      if (seg.type === 'mention' && seg.id && !seen.has(seg.id)) {
        seen.add(seg.id);
        const info = traceIndex.entityMap.get(seg.id);
        list.push({
          id: seg.id,
          broken: !info,
          title: info ? `${info.id}: ${info.title}` : `Missing ID: ${seg.id}`,
        });
      }
    }
    return list;
  }, [value, traceIndex]);

  const handleCursor = (el: HTMLInputElement | HTMLTextAreaElement) => {
    const pos = el.selectionStart ?? el.value.length;
    const triggered = detectMentionTrigger(el.value, pos);
    setMention(triggered);
    setActiveIndex(0);
  };

  const insertCandidate = (
    el: HTMLInputElement | HTMLTextAreaElement | null,
    id: string,
  ) => {
    if (!mention) return;
    const prefix = value.slice(0, mention.start);
    const suffix = value.slice(mention.end);
    const inserted = `@${id}`;
    const needsSpace = suffix.length === 0 || !/^[\s.,;:!?)]/.test(suffix);
    const next = `${prefix}${inserted}${needsSpace ? ' ' : ''}${suffix}`;
    onChange(next);
    setMention(null);
    if (el) {
      const nextPos = prefix.length + inserted.length + (needsSpace ? 1 : 0);
      window.requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
      });
    }
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    el: HTMLInputElement | HTMLTextAreaElement | null,
  ) => {
    if (!mention || candidates.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % candidates.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + candidates.length) % candidates.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      insertCandidate(el, candidates[activeIndex].id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setMention(null);
    }
  };

  return {
    mention,
    setMention,
    candidates,
    activeIndex,
    setActiveIndex,
    mentionChips,
    handleCursor,
    insertCandidate,
    handleKeyDown,
    jumpToEntity,
  };
}

export const MentionTextarea: React.FC<SharedMentionProps & { rows?: number }> = ({
  value,
  onChange,
  placeholder = 'Supports @ID mentions (e.g. @SCH-01, @RES-01.fn)...',
  className = '',
  id,
  ariaLabel,
  rows = 5,
  showChipPreview = true,
  autoFocus,
}) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const auto = useMentionAutocomplete(value, onChange);
  useAutoGrow(ref, value);

  return (
    <div className="relative">
      <textarea
        ref={ref}
        id={id}
        aria-label={ariaLabel}
        rows={rows}
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          auto.handleCursor(e.target);
        }}
        onClick={(e) => auto.handleCursor(e.currentTarget)}
        onKeyUp={(e) => {
          if (['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) return;
          auto.handleCursor(e.currentTarget);
        }}
        onKeyDown={(e) => auto.handleKeyDown(e, ref.current)}
        onBlur={() => window.setTimeout(() => auto.setMention(null), 150)}
        className={`qs-input overflow-hidden resize-none leading-relaxed ${className}`}
      />
      {auto.mention && auto.candidates.length > 0 && (
        <div
          role="listbox"
          className="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-lg border qs-border qs-panel shadow-xl p-1"
        >
          {auto.candidates.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={idx === auto.activeIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                auto.insertCandidate(ref.current, item.id);
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded flex items-center justify-between gap-2 text-xs cursor-pointer min-w-0 ${
                idx === auto.activeIndex ? 'bg-cyan-500/20' : 'hover:bg-slate-500/15'
              }`}
            >
              <span className="truncate flex-1 font-medium min-w-0">{item.title}</span>
              <EntityBadge id={item.id} prefix="@" idOnly className="shrink-0" />
            </button>
          ))}
        </div>
      )}
      {showChipPreview && auto.mentionChips.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 min-w-0">
          {auto.mentionChips.map((chip) => (
            <EntityBadge
              key={chip.id}
              id={chip.id}
              prefix="@"
              broken={chip.broken}
              title={chip.title}
              onClick={chip.broken ? undefined : () => auto.jumpToEntity(chip.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const MentionInput: React.FC<SharedMentionProps> = ({
  value,
  onChange,
  placeholder = 'Supports @ID mentions...',
  className = '',
  id,
  ariaLabel,
  showChipPreview = true,
  autoFocus,
}) => {
  const ref = useRef<HTMLInputElement | null>(null);
  const auto = useMentionAutocomplete(value, onChange);

  return (
    <div className="relative">
      <input
        ref={ref}
        id={id}
        type="text"
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          auto.handleCursor(e.target);
        }}
        onClick={(e) => auto.handleCursor(e.currentTarget)}
        onKeyUp={(e) => {
          if (['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) return;
          auto.handleCursor(e.currentTarget);
        }}
        onKeyDown={(e) => auto.handleKeyDown(e, ref.current)}
        onBlur={() => window.setTimeout(() => auto.setMention(null), 150)}
        className={`qs-input ${className}`}
      />
      {auto.mention && auto.candidates.length > 0 && (
        <div
          role="listbox"
          className="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-lg border qs-border qs-panel shadow-xl p-1"
        >
          {auto.candidates.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={idx === auto.activeIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                auto.insertCandidate(ref.current, item.id);
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded flex items-center justify-between gap-2 text-xs cursor-pointer min-w-0 ${
                idx === auto.activeIndex ? 'bg-cyan-500/20' : 'hover:bg-slate-500/15'
              }`}
            >
              <span className="truncate flex-1 font-medium min-w-0">{item.title}</span>
              <EntityBadge id={item.id} prefix="@" idOnly className="shrink-0" />
            </button>
          ))}
        </div>
      )}
      {showChipPreview && auto.mentionChips.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 min-w-0">
          {auto.mentionChips.map((chip) => (
            <EntityBadge
              key={chip.id}
              id={chip.id}
              prefix="@"
              broken={chip.broken}
              title={chip.title}
              onClick={chip.broken ? undefined : () => auto.jumpToEntity(chip.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
