import React, { useEffect } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import type { DesignAsset } from '../../model/types';
import { formatByteSize } from '../../engine/designSystem';
import { useProjectStore } from '../../store/ProjectStoreContext';
import { EntityBadge } from './EntityBadge';
import { MarkdownText } from './MarkdownText';

interface AssetLightboxProps {
  asset: DesignAsset | null;
  onClose: () => void;
}

export const AssetLightbox: React.FC<AssetLightboxProps> = ({ asset, onClose }) => {
  const { jumpToEntity } = useProjectStore();

  useEffect(() => {
    if (!asset) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [asset, onClose]);

  if (!asset) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Asset preview ${asset.title}`}
        data-testid="asset-lightbox"
        className="w-full max-w-4xl max-h-[90vh] rounded-xl border qs-border qs-panel shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-4 py-3 border-b qs-border-subtle flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-sm truncate">{asset.title}</span>
            <EntityBadge id={asset.id} idOnly />
            <span className="text-[11px] font-mono qs-muted shrink-0">
              {asset.kind}
              {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
              {` · ${formatByteSize(asset.byteSize)}`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                jumpToEntity(asset.id);
              }}
              className="qs-btn !py-1 !px-2 !text-xs"
            >
              Open in Design
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close asset preview"
              className="qs-btn !p-1.5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 flex items-center justify-center qs-blueprint-bg min-h-[260px]">
          <img
            src={asset.dataUrl}
            alt={asset.title}
            className="max-w-full max-h-[70vh] rounded-lg border qs-border shadow-lg object-contain bg-slate-900/20"
          />
        </div>

        {asset.notes && (
          <div className="shrink-0 px-4 py-2.5 border-t qs-border-subtle text-xs qs-muted">
            <MarkdownText text={asset.notes} />
          </div>
        )}
      </div>
    </div>
  );
};
