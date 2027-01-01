import React, { useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';

export interface CopyLinkButtonProps {
  entityId?: string;
  label?: string;
  className?: string;
  size?: 'xs' | 'sm';
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

export const CopyLinkButton: React.FC<CopyLinkButtonProps> = ({
  entityId,
  label,
  className = '',
  size = 'xs',
}) => {
  const { getDeepLinkUrl, pushToast } = useProjectStore();
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const url = getDeepLinkUrl(entityId);
    await copyText(url);
    setCopied(true);
    pushToast(entityId ? `Copied deep link for ${entityId}` : 'Copied deep link', 'success');
    window.setTimeout(() => setCopied(false), 1800);
  };

  const sizeCls =
    size === 'sm' ? '!py-1.5 !px-2 !text-xs' : '!py-0.5 !px-1.5 !text-[10px]';

  return (
    <button
      type="button"
      data-copy-link={entityId ?? 'current'}
      onClick={handleCopy}
      title={entityId ? `Copy deep link to ${entityId}` : 'Copy deep link to current view'}
      aria-label={entityId ? `Copy deep link to ${entityId}` : 'Copy deep link'}
      className={`qs-btn inline-flex items-center gap-1 shrink-0 ${sizeCls} ${className}`}
    >
      {copied ? (
        <Check className="w-3 h-3 text-emerald-400" />
      ) : (
        <Link2 className="w-3 h-3" />
      )}
      {label ? <span>{copied ? 'Copied' : label}</span> : null}
    </button>
  );
};
