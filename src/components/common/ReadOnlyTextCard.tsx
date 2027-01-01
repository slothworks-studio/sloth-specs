import React from 'react';
import { Pencil } from 'lucide-react';
import { MentionText } from './MentionInput';

export interface ReadOnlyTextCardProps {
  text: string;
  placeholder?: string;
  onClick: () => void;
  active?: boolean;
  plainText?: boolean;
  className?: string;
  ariaLabel?: string;
}

export const ReadOnlyTextCard: React.FC<ReadOnlyTextCardProps> = ({
  text,
  placeholder = 'Click to add details...',
  onClick,
  active = false,
  plainText = false,
  className = '',
  ariaLabel,
}) => {
  const hasText = text.trim().length > 0;

  return (
    <div
      role="button"
      tabIndex={0}
      data-readonly-card=""
      aria-label={ariaLabel}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className={`group relative rounded-lg border px-3 py-2.5 text-sm leading-relaxed text-left cursor-pointer transition-colors min-w-0 ${
        active
          ? 'border-cyan-400 bg-cyan-500/10 ring-1 ring-cyan-400/50'
          : 'qs-border-subtle qs-surface-2/35 hover:border-cyan-500/50 hover:bg-cyan-500/5'
      } ${className}`}
    >
      <div className="pr-6 min-w-0">
        {hasText ? (
          plainText ? (
            <span className="whitespace-pre-wrap break-words">{text}</span>
          ) : (
            <MentionText text={text} />
          )
        ) : (
          <span className="italic qs-muted text-xs">{placeholder}</span>
        )}
      </div>
      <span
        aria-hidden="true"
        className={`absolute top-2.5 right-2.5 qs-muted transition-opacity ${
          active ? 'opacity-100 text-cyan-400' : 'opacity-40 group-hover:opacity-100 group-hover:text-cyan-400'
        }`}
      >
        <Pencil className="w-3.5 h-3.5" />
      </span>
    </div>
  );
};
