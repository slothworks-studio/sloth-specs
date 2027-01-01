import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectOptionGroup {
  label: string;
  options: SelectOption[];
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options?: SelectOption[];
  groups?: SelectOptionGroup[];
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  size?: 'xs' | 'sm';
  mono?: boolean;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export const Select: React.FC<SelectProps> = ({
  value,
  onChange,
  options,
  groups,
  placeholder = 'Select...',
  ariaLabel,
  disabled = false,
  className = '',
  size = 'sm',
  mono = false,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const flatOptions = useMemo<SelectOption[]>(() => {
    if (groups && groups.length > 0) {
      return groups.flatMap((g) => g.options);
    }
    return options ?? [];
  }, [options, groups]);

  const selectedOption = useMemo(
    () => flatOptions.find((o) => o.value === value) ?? null,
    [flatOptions, value],
  );

  const computeCoords = (): MenuCoords | null => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return null;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const maxW = Math.max(120, vw - margin * 2);
    const width = Math.min(maxW, Math.max(rect.width, 160));
    const left = Math.max(margin, Math.min(rect.left, vw - width - margin));
    const spaceBelow = vh - rect.bottom - margin - 4;
    const spaceAbove = rect.top - margin - 4;

    if (spaceBelow >= 140 || spaceBelow >= spaceAbove) {
      return {
        top: rect.bottom + 4,
        left,
        width,
        maxHeight: Math.min(280, Math.max(100, spaceBelow)),
      };
    }
    return {
      bottom: vh - rect.top + 4,
      left,
      width,
      maxHeight: Math.min(280, Math.max(100, spaceAbove)),
    };
  };

  const openMenu = () => {
    if (disabled) return;
    const next = computeCoords();
    setCoords(next);
    const idx = flatOptions.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
    setOpen(true);
  };

  const closeMenu = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const choose = (val: string) => {
    onChange(val);
    closeMenu();
    triggerRef.current?.focus();
  };

  // Reposition on external scroll/resize (close only if trigger scrolls out of viewport)
  useEffect(() => {
    if (!open) return;
    const syncPosition = () => {
      const el = triggerRef.current;
      if (!el) {
        closeMenu();
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        closeMenu();
        return;
      }
      const next = computeCoords();
      if (next) setCoords(next);
    };
    const onResize = () => closeMenu();
    const onScroll = (e: Event) => {
      if (listRef.current && e.target instanceof Node && listRef.current.contains(e.target)) {
        return;
      }
      syncPosition();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  // Keep active keyboard option scrolled into view (strictly within the listbox, never scrolling ancestor containers)
  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const list = listRef.current;
    const el = list.querySelector(`[data-option-idx="${activeIndex}"]`);
    if (el instanceof HTMLElement) {
      const elTop = el.offsetTop;
      const elBottom = elTop + el.offsetHeight;
      if (elTop < list.scrollTop) {
        list.scrollTop = elTop;
      } else if (elBottom > list.scrollTop + list.clientHeight) {
        list.scrollTop = elBottom - list.clientHeight;
      }
    }
  }, [open, activeIndex]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu();
    } else if (e.key === 'Tab') {
      closeMenu();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatOptions.length > 0) {
        setActiveIndex((i) => (i + 1) % flatOptions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatOptions.length > 0) {
        setActiveIndex((i) => (i - 1 + flatOptions.length) % flatOptions.length);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const target = flatOptions[activeIndex];
      if (target) choose(target.value);
    }
  };

  const sizeCls =
    size === 'xs'
      ? '!py-1 !px-2 !text-xs min-h-[30px]'
      : '!py-1.5 !px-2.5 text-xs sm:text-sm min-h-[36px]';

  let runningIdx = 0;

  const renderOption = (opt: SelectOption) => {
    const idx = runningIdx;
    runningIdx += 1;
    const isSelected = opt.value === value;
    const isActive = idx === activeIndex;
    return (
      <button
        key={`${opt.value}-${idx}`}
        type="button"
        role="option"
        data-option-idx={idx}
        aria-selected={isSelected}
        onMouseEnter={() => setActiveIndex(idx)}
        onClick={() => choose(opt.value)}
        className={`w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition-colors min-h-[32px] ${
          isActive
            ? 'bg-cyan-500/20 text-cyan-800 dark:text-cyan-100'
            : isSelected
              ? 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 font-medium'
              : 'hover:bg-slate-500/10'
        } ${mono ? 'font-mono' : ''}`}
      >
        <span className="truncate min-w-0 flex-1">{opt.label}</span>
        {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-cyan-500" />}
      </button>
    );
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={handleKeyDown}
        className={`qs-input flex items-center justify-between gap-2 text-left min-w-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${sizeCls} ${
          mono ? 'font-mono' : ''
        } ${className}`}
      >
        <span className={`truncate min-w-0 flex-1 ${selectedOption ? '' : 'qs-muted'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 qs-muted shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-cyan-400' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[70]" onClick={closeMenu} />
            <div
              ref={listRef}
              role="listbox"
              aria-label={ariaLabel}
              style={{
                position: 'fixed',
                top: coords.top,
                bottom: coords.bottom,
                left: coords.left,
                width: coords.width,
                maxHeight: coords.maxHeight,
              }}
              className="z-[75] rounded-lg border qs-border qs-panel shadow-2xl p-1 overflow-y-auto space-y-0.5"
            >
              {flatOptions.length === 0 ? (
                <div className="px-2.5 py-2 text-xs qs-muted italic">No options</div>
              ) : groups && groups.length > 0 ? (
                groups
                  .filter((g) => g.options.length > 0)
                  .map((group) => (
                    <div key={group.label} className="space-y-0.5 pb-1 last:pb-0">
                      <div className="px-2.5 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider qs-muted">
                        {group.label}
                      </div>
                      {group.options.map(renderOption)}
                    </div>
                  ))
              ) : (
                flatOptions.map(renderOption)
              )}
            </div>
          </>,
          document.body,
        )}
    </>
  );
};
