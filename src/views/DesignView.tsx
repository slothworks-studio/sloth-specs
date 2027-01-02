import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Eye,
  ImagePlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import {
  ASSET_KINDS,
  COLOR_ROLES,
  DEFAULT_TOKEN_CATEGORIES,
  type AssetKind,
  type ColorRole,
  type DesignAsset,
  type DesignSystemDef,
  type DesignTab,
  type DesignToken,
} from '../model/types';
import { assetPathForDocsDir, nextId, slugify } from '../model/ids';
import {
  assetExportFilename,
  computeContrastRatio,
  contrastGrade,
  decodeHtmlAssetContent,
  formatByteSize,
  generateDesignSystemCss,
  isHtmlAsset,
  processUploadedAssetFile,
} from '../engine/designSystem';
import { EntityBadge } from '../components/common/EntityBadge';
import { CopyLinkButton } from '../components/common/CopyLinkButton';
import { MentionInput, MentionTextarea } from '../components/common/MentionInput';
import { MarkdownText } from '../components/common/MarkdownText';
import { BacklinksPanel } from '../components/common/BacklinksPanel';
import { SafeDeleteModal } from '../components/common/SafeDeleteModal';
import { Select } from '../components/common/Select';
import { AssetLightbox } from '../components/common/AssetLightbox';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { arrayMove, DragHandle, usePointerReorder } from '../components/common/usePointerReorder';

const EMPTY_DS: DesignSystemDef = { colors: [], tokens: [], rules: [], assets: [] };

export const DesignView: React.FC = () => {
  const { project, updateProject, designTab, setDesignTab, pushToast } = useProjectStore();
  const ds = project.designSystem ?? EMPTY_DS;

  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string; kind: 'color' | 'token' | 'rule' | 'asset' } | null>(null);
  const [showCss, setShowCss] = useState(false);
  const [copiedCss, setCopiedCss] = useState(false);
  const [optimizeRasters, setOptimizeRasters] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [lightboxAsset, setLightboxAsset] = useState<DesignAsset | null>(null);
  const [customCategoryRows, setCustomCategoryRows] = useState<Record<string, boolean>>({});
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const primarySurfaceLight =
    ds.colors.find((c) => c.role === 'Surface')?.lightHex ?? '#ffffff';
  const primarySurfaceDark =
    ds.colors.find((c) => c.role === 'Surface')?.darkHex ?? '#111827';

  const cssOutput = useMemo(() => generateDesignSystemCss(ds), [ds]);

  const mutateDs = (
    fn: (current: DesignSystemDef, counters: Record<string, number>) => {
      designSystem: DesignSystemDef;
      counters: Record<string, number>;
    },
    coalesceKey?: string,
  ) => {
    updateProject(
      (prev) => {
        const curDs = prev.designSystem ?? EMPTY_DS;
        const result = fn(curDs, prev.counters);
        return { ...prev, counters: result.counters, designSystem: result.designSystem };
      },
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  // --- Palette helpers ---
  const addColor = () => {
    mutateDs((cur, counters) => {
      const next = nextId(counters, 'CLR');
      return {
        counters: next.counters,
        designSystem: {
          ...cur,
          colors: [
            ...cur.colors,
            { id: next.id, name: 'New Color', role: 'Accent', lightHex: '#0284c7', darkHex: '#22d3ee', usage: '' },
          ],
        },
      };
    });
  };

  const applyColorPreset = (preset: 'slate-cyan' | 'warm-neutral') => {
    const items =
      preset === 'slate-cyan'
        ? [
            { name: 'Primary', role: 'Brand' as ColorRole, lightHex: '#0284c7', darkHex: '#22d3ee', usage: 'Primary buttons & focus states' },
            { name: 'Canvas', role: 'Surface' as ColorRole, lightHex: '#f8fafc', darkHex: '#0b1120', usage: 'Page backdrop' },
            { name: 'Card', role: 'Surface' as ColorRole, lightHex: '#ffffff', darkHex: '#111827', usage: 'Panels and cards' },
            { name: 'Text Primary', role: 'Text' as ColorRole, lightHex: '#0f172a', darkHex: '#f1f5f9', usage: 'Headings and body copy' },
          ]
        : [
            { name: 'Terracotta', role: 'Brand' as ColorRole, lightHex: '#c2410c', darkHex: '#fb923c', usage: 'Primary actions' },
            { name: 'Parchment', role: 'Surface' as ColorRole, lightHex: '#faf8f5', darkHex: '#1c1917', usage: 'Page backdrop' },
            { name: 'Panel', role: 'Surface' as ColorRole, lightHex: '#ffffff', darkHex: '#292524', usage: 'Elevated cards' },
            { name: 'Espresso', role: 'Text' as ColorRole, lightHex: '#1c1917', darkHex: '#f5f5f4', usage: 'Primary copy' },
          ];
    mutateDs((cur, counters) => {
      let c = counters;
      const added = items.map((item) => {
        const res = nextId(c, 'CLR');
        c = res.counters;
        return { id: res.id, ...item };
      });
      return { counters: c, designSystem: { ...cur, colors: [...cur.colors, ...added] } };
    });
    pushToast(`Added ${preset === 'slate-cyan' ? 'Slate Cyan' : 'Warm Neutral'} swatches`, 'success');
  };

  // --- Token helpers ---
  const addToken = () => {
    mutateDs((cur, counters) => {
      const next = nextId(counters, 'TOK');
      return {
        counters: next.counters,
        designSystem: {
          ...cur,
          tokens: [
            ...cur.tokens,
            { id: next.id, name: `--custom-${next.id.toLowerCase()}`, category: 'Other', value: '', notes: '' },
          ],
        },
      };
    });
  };

  const addStarterTokens = () => {
    const starters = [
      { name: '--font-sans', category: 'Typography', value: 'system-ui, sans-serif', notes: 'UI text' },
      { name: '--font-mono', category: 'Typography', value: 'ui-monospace, monospace', notes: 'Code & IDs' },
      { name: '--radius-md', category: 'Radius', value: '0.5rem', notes: 'Inputs & buttons' },
      { name: '--space-4', category: 'Spacing', value: '1rem', notes: 'Standard section padding' },
      { name: '--border-hairline', category: 'Border', value: '1px solid', notes: 'Default divider weight' },
    ];
    mutateDs((cur, counters) => {
      let c = counters;
      const added: DesignToken[] = [];
      for (const s of starters) {
        if (cur.tokens.some((t) => t.name === s.name)) continue;
        const res = nextId(c, 'TOK');
        c = res.counters;
        added.push({ id: res.id, ...s });
      }
      return { counters: c, designSystem: { ...cur, tokens: [...cur.tokens, ...added] } };
    });
    pushToast('Added starter design tokens', 'success');
  };

  const tokenReorder = usePointerReorder(
    ds.tokens.map((t) => t.id),
    (from, to) =>
      mutateDs((cur, counters) => ({
        counters,
        designSystem: { ...cur, tokens: arrayMove(cur.tokens, from, to) },
      })),
  );

  const ruleReorder = usePointerReorder(
    ds.rules.map((r) => r.id),
    (from, to) =>
      mutateDs((cur, counters) => ({
        counters,
        designSystem: { ...cur, rules: arrayMove(cur.rules, from, to) },
      })),
  );

  const editingRule = editingRuleId
    ? ds.rules.find((r) => r.id === editingRuleId) ?? null
    : null;

  const copyCss = async () => {
    try {
      await navigator.clipboard.writeText(cssOutput);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = cssOutput;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCss(true);
    pushToast('Copied CSS variables to clipboard', 'success');
    window.setTimeout(() => setCopiedCss(false), 1800);
  };

  // --- Rule helpers ---
  const addRule = () => {
    mutateDs((cur, counters) => {
      const next = nextId(counters, 'RULE');
      setEditingRuleId(next.id);
      return {
        counters: next.counters,
        designSystem: {
          ...cur,
          rules: [...cur.rules, { id: next.id, title: 'New Design Rule', category: 'Layout', text: '' }],
        },
      };
    });
  };

  // --- Asset upload helpers ---
  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) =>
        f.type.startsWith('image/') ||
        f.type === 'text/html' ||
        /\.(svg|png|jpe?g|webp|gif|html?)$/i.test(f.name),
    );
    if (files.length === 0) {
      pushToast('No supported files selected (.svg, .png, .jpg, .webp, .gif, .html)', 'warning');
      return;
    }
    try {
      const processed = await Promise.all(
        files.map((f) => processUploadedAssetFile(f, { optimizeRasters })),
      );
      mutateDs((cur, counters) => {
        let c = counters;
        const added: DesignAsset[] = processed.map((p) => {
          const next = nextId(c, 'AST');
          c = next.counters;
          const html = isHtmlAsset(p);
          const ext = html ? 'html' : (p.filename.split('.').pop()?.toLowerCase() ?? 'png');
          return {
            id: next.id,
            title: p.title,
            kind: html ? 'Prototype' : 'Mockup',
            filename: `${next.id}-${slugify(p.title)}.${ext}`,
            mimeType: p.mimeType,
            dataUrl: p.dataUrl,
            byteSize: p.byteSize,
            width: p.width,
            height: p.height,
            notes: '',
          };
        });
        return { counters: c, designSystem: { ...cur, assets: [...cur.assets, ...added] } };
      });
      pushToast(`Added ${processed.length} asset${processed.length === 1 ? '' : 's'}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Asset upload failed', 'error');
    }
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    mutateDs((cur, counters) => {
      if (pendingDelete.kind === 'color') {
        return { counters, designSystem: { ...cur, colors: cur.colors.filter((c) => c.id !== pendingDelete.id) } };
      }
      if (pendingDelete.kind === 'token') {
        return { counters, designSystem: { ...cur, tokens: cur.tokens.filter((t) => t.id !== pendingDelete.id) } };
      }
      if (pendingDelete.kind === 'rule') {
        if (editingRuleId === pendingDelete.id) setEditingRuleId(null);
        return { counters, designSystem: { ...cur, rules: cur.rules.filter((r) => r.id !== pendingDelete.id) } };
      }
      return { counters, designSystem: { ...cur, assets: cur.assets.filter((a) => a.id !== pendingDelete.id) } };
    });
    setPendingDelete(null);
  };

  const tabs: Array<{ id: DesignTab; label: string; count: number }> = [
    { id: 'palette', label: 'Palette', count: ds.colors.length },
    { id: 'tokens', label: 'Tokens', count: ds.tokens.length },
    { id: 'rules', label: 'Rules', count: ds.rules.length },
    { id: 'assets', label: 'Assets', count: ds.assets.length },
  ];

  const renderContrastPill = (ratio: number | null, labelPrefix: string) => {
    const grade = contrastGrade(ratio);
    const toneCls =
      grade.tone === 'ok'
        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
        : grade.tone === 'warn'
          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40';
    return (
      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${toneCls}`}>
        {labelPrefix} {ratio !== null ? `${ratio}:1` : '—'} ({grade.label})
      </span>
    );
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Segmented header */}
      <div className="shrink-0 px-4 py-2.5 border-b qs-border-subtle qs-panel flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border qs-border overflow-hidden">
          {tabs.map((tab) => {
            const active = designTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDesignTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors min-h-[34px] inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-cyan-600 text-white'
                    : 'qs-surface-2 qs-muted hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`font-mono text-[10px] ${active ? 'opacity-90' : 'opacity-65'}`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
        <span className="hidden md:inline text-xs qs-muted">
          Lightweight flat style guide, custom tokens, rules &amp; linked mockup assets
        </span>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 min-w-0">
        {/* --- PALETTE TAB --- */}
        {designTab === 'palette' && (
          <div className="max-w-5xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">Color Palette ({ds.colors.length})</h2>
                <p className="text-xs qs-muted">
                  Flat named swatches with light/dark hex values and live WCAG contrast checks against your Surface color.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => applyColorPreset('slate-cyan')} className="qs-btn !text-xs">
                  <Sparkles className="w-3.5 h-3.5" />
                  Slate Cyan
                </button>
                <button type="button" onClick={() => applyColorPreset('warm-neutral')} className="qs-btn !text-xs">
                  <Sparkles className="w-3.5 h-3.5" />
                  Warm Neutral
                </button>
                <button type="button" onClick={addColor} className="qs-btn qs-btn-primary !text-xs">
                  <Plus className="w-3.5 h-3.5" />
                  Add Color
                </button>
              </div>
            </div>

            {ds.colors.length === 0 ? (
              <div className="qs-panel rounded-xl p-10 text-center text-sm qs-muted">
                No color swatches yet. Add one or apply a preset above.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {ds.colors.map((swatch) => {
                  const lightRatio = computeContrastRatio(swatch.lightHex, primarySurfaceLight);
                  const darkRatio = swatch.darkHex
                    ? computeContrastRatio(swatch.darkHex, primarySurfaceDark)
                    : null;
                  return (
                    <article key={swatch.id} className="qs-panel rounded-xl p-4 space-y-3 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <input
                            type="text"
                            aria-label="Color name"
                            value={swatch.name}
                            onChange={(e) =>
                              mutateDs(
                                (cur, counters) => ({
                                  counters,
                                  designSystem: {
                                    ...cur,
                                    colors: cur.colors.map((c) =>
                                      c.id === swatch.id ? { ...c, name: e.target.value } : c,
                                    ),
                                  },
                                }),
                                `clr-name:${swatch.id}`,
                              )
                            }
                            className="qs-input font-semibold flex-1 min-w-0"
                          />
                          <EntityBadge id={swatch.id} idOnly />
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingDelete({ id: swatch.id, title: swatch.name, kind: 'color' })}
                          className="qs-btn qs-btn-danger !p-1.5"
                          aria-label={`Delete ${swatch.id}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <div
                          className="h-10 flex-1 rounded-lg border qs-border shadow-inner flex items-center justify-center text-[10px] font-mono"
                          style={{ background: swatch.lightHex }}
                          title={`Light: ${swatch.lightHex}`}
                        />
                        {swatch.darkHex && (
                          <div
                            className="h-10 flex-1 rounded-lg border qs-border shadow-inner"
                            style={{ background: swatch.darkHex }}
                            title={`Dark: ${swatch.darkHex}`}
                          />
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <label className="space-y-1 block min-w-0">
                          <span className="text-[10px] font-semibold uppercase tracking-wider qs-muted">Role</span>
                          <Select
                            ariaLabel="Color role"
                            size="xs"
                            value={swatch.role}
                            onChange={(val) =>
                              mutateDs((cur, counters) => ({
                                counters,
                                designSystem: {
                                  ...cur,
                                  colors: cur.colors.map((c) =>
                                    c.id === swatch.id ? { ...c, role: val as ColorRole } : c,
                                  ),
                                },
                              }))
                            }
                            options={COLOR_ROLES.map((r) => ({ value: r, label: r }))}
                          />
                        </label>
                        <label className="space-y-1 block min-w-0">
                          <span className="text-[10px] font-semibold uppercase tracking-wider qs-muted">Light Hex</span>
                          <div className="flex items-center gap-1">
                            <input
                              type="color"
                              value={/^#[0-9a-fA-F]{6}$/.test(swatch.lightHex) ? swatch.lightHex : '#0284c7'}
                              onChange={(e) =>
                                mutateDs((cur, counters) => ({
                                  counters,
                                  designSystem: {
                                    ...cur,
                                    colors: cur.colors.map((c) =>
                                      c.id === swatch.id ? { ...c, lightHex: e.target.value } : c,
                                    ),
                                  },
                                }))
                              }
                              className="w-8 h-8 rounded border qs-border cursor-pointer bg-transparent shrink-0"
                            />
                            <input
                              type="text"
                              value={swatch.lightHex}
                              onChange={(e) =>
                                mutateDs(
                                  (cur, counters) => ({
                                    counters,
                                    designSystem: {
                                      ...cur,
                                      colors: cur.colors.map((c) =>
                                        c.id === swatch.id ? { ...c, lightHex: e.target.value } : c,
                                      ),
                                    },
                                  }),
                                  `clr-l:${swatch.id}`,
                                )
                              }
                              className="qs-input !py-1 !px-2 !text-xs font-mono min-w-0"
                            />
                          </div>
                        </label>
                        <label className="space-y-1 block min-w-0">
                          <span className="text-[10px] font-semibold uppercase tracking-wider qs-muted">Dark Hex</span>
                          <div className="flex items-center gap-1">
                            <input
                              type="color"
                              value={swatch.darkHex && /^#[0-9a-fA-F]{6}$/.test(swatch.darkHex) ? swatch.darkHex : '#22d3ee'}
                              onChange={(e) =>
                                mutateDs((cur, counters) => ({
                                  counters,
                                  designSystem: {
                                    ...cur,
                                    colors: cur.colors.map((c) =>
                                      c.id === swatch.id ? { ...c, darkHex: e.target.value } : c,
                                    ),
                                  },
                                }))
                              }
                              className="w-8 h-8 rounded border qs-border cursor-pointer bg-transparent shrink-0"
                            />
                            <input
                              type="text"
                              placeholder="Optional"
                              value={swatch.darkHex ?? ''}
                              onChange={(e) =>
                                mutateDs(
                                  (cur, counters) => ({
                                    counters,
                                    designSystem: {
                                      ...cur,
                                      colors: cur.colors.map((c) =>
                                        c.id === swatch.id ? { ...c, darkHex: e.target.value || undefined } : c,
                                      ),
                                    },
                                  }),
                                  `clr-d:${swatch.id}`,
                                )
                              }
                              className="qs-input !py-1 !px-2 !text-xs font-mono min-w-0"
                            />
                          </div>
                        </label>
                      </div>

                      {swatch.role !== 'Surface' && (
                        <div className="flex flex-wrap gap-1.5">
                          {renderContrastPill(lightRatio, 'Light')}
                          {swatch.darkHex ? renderContrastPill(darkRatio, 'Dark') : null}
                        </div>
                      )}

                      <MentionInput
                        value={swatch.usage ?? ''}
                        placeholder="Usage note (supports @ID)..."
                        onChange={(val) =>
                          mutateDs(
                            (cur, counters) => ({
                              counters,
                              designSystem: {
                                ...cur,
                                colors: cur.colors.map((c) =>
                                  c.id === swatch.id ? { ...c, usage: val } : c,
                                ),
                              },
                            }),
                            `clr-use:${swatch.id}`,
                          )
                        }
                      />

                      <BacklinksPanel entityId={swatch.id} />
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* --- TOKENS TAB --- */}
        {designTab === 'tokens' && (
          <div className="max-w-5xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">Design Tokens ({ds.tokens.length})</h2>
                <p className="text-xs qs-muted">
                  Flat key/value table — add any custom token name and pick a preset or custom category.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={addStarterTokens} className="qs-btn !text-xs">
                  <Sparkles className="w-3.5 h-3.5" />
                  Add Starters
                </button>
                <button type="button" onClick={() => setShowCss((v) => !v)} className="qs-btn !text-xs">
                  {showCss ? <Eye className="w-3.5 h-3.5" /> : <Code2 className="w-3.5 h-3.5" />}
                  {showCss ? 'Hide CSS' : 'CSS Variables'}
                </button>
                <button type="button" onClick={copyCss} className="qs-btn !text-xs">
                  {copiedCss ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCss ? 'Copied' : 'Copy CSS'}
                </button>
                <button type="button" onClick={addToken} className="qs-btn qs-btn-primary !text-xs">
                  <Plus className="w-3.5 h-3.5" />
                  Add Token
                </button>
              </div>
            </div>

            {showCss && (
              <pre className="qs-panel rounded-xl p-4 text-xs font-mono overflow-x-auto whitespace-pre-wrap">
                {cssOutput}
              </pre>
            )}

            <section className="qs-panel rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                  <thead>
                    <tr className="border-b qs-border-subtle qs-surface-2/60 text-[11px] uppercase tracking-wider qs-muted">
                      <th className="py-2 pl-3 pr-1 w-9" aria-label="Reorder" />
                      <th className="py-2 px-2 w-48">Token Name</th>
                      <th className="py-2 px-2 w-52">Category</th>
                      <th className="py-2 px-2 w-48">Value</th>
                      <th className="py-2 px-2">Notes</th>
                      <th className="py-2 pl-2 pr-3 w-12 text-right">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-500/15">
                    {ds.tokens.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center qs-muted italic">
                          No tokens yet. Click Add Token to define your own custom token names.
                        </td>
                      </tr>
                    ) : (
                      ds.tokens.map((tok, idx) => {
                        const dragItem = tokenReorder.getItemProps(tok.id, idx);
                        const isCustomCat =
                          customCategoryRows[tok.id] || !DEFAULT_TOKEN_CATEGORIES.includes(tok.category);
                        return (
                          <tr
                            key={tok.id}
                            ref={dragItem.ref}
                            style={dragItem.style}
                            data-dragging={dragItem['data-dragging']}
                            data-token-row={tok.id}
                            className={`align-middle hover:bg-slate-500/5 ${dragItem.className}`}
                          >
                            <td className="py-2 pl-3 pr-1">
                              <DragHandle {...tokenReorder.getHandleProps(tok.id, idx)} />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                aria-label="Token name"
                                value={tok.name}
                                onChange={(e) =>
                                  mutateDs(
                                    (cur, counters) => ({
                                      counters,
                                      designSystem: {
                                        ...cur,
                                        tokens: cur.tokens.map((t) =>
                                          t.id === tok.id ? { ...t, name: e.target.value } : t,
                                        ),
                                      },
                                    }),
                                    `tok-name:${tok.id}`,
                                  )
                                }
                                placeholder="--my-token"
                                className="qs-input !py-1 !px-2 !text-xs font-mono"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <div className="flex items-center gap-1 min-w-0">
                                <Select
                                  ariaLabel="Token category"
                                  size="xs"
                                  value={isCustomCat ? '__CUSTOM__' : tok.category}
                                  onChange={(val) => {
                                    if (val === '__CUSTOM__') {
                                      setCustomCategoryRows((p) => ({ ...p, [tok.id]: true }));
                                    } else {
                                      setCustomCategoryRows((p) => ({ ...p, [tok.id]: false }));
                                      mutateDs((cur, counters) => ({
                                        counters,
                                        designSystem: {
                                          ...cur,
                                          tokens: cur.tokens.map((t) =>
                                            t.id === tok.id ? { ...t, category: val } : t,
                                          ),
                                        },
                                      }));
                                    }
                                  }}
                                  options={[
                                    ...DEFAULT_TOKEN_CATEGORIES.map((c) => ({ value: c, label: c })),
                                    { value: '__CUSTOM__', label: 'Custom...' },
                                  ]}
                                  className={isCustomCat ? '!w-24 shrink-0' : 'flex-1'}
                                />
                                {isCustomCat && (
                                  <input
                                    type="text"
                                    aria-label="Custom token category"
                                    placeholder="Category..."
                                    value={tok.category}
                                    onChange={(e) =>
                                      mutateDs(
                                        (cur, counters) => ({
                                          counters,
                                          designSystem: {
                                            ...cur,
                                            tokens: cur.tokens.map((t) =>
                                              t.id === tok.id ? { ...t, category: e.target.value } : t,
                                            ),
                                          },
                                        }),
                                        `tok-cat:${tok.id}`,
                                      )
                                    }
                                    className="qs-input !py-1 !px-2 !text-xs min-w-0 flex-1"
                                  />
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                aria-label="Token value"
                                value={tok.value}
                                onChange={(e) =>
                                  mutateDs(
                                    (cur, counters) => ({
                                      counters,
                                      designSystem: {
                                        ...cur,
                                        tokens: cur.tokens.map((t) =>
                                          t.id === tok.id ? { ...t, value: e.target.value } : t,
                                        ),
                                      },
                                    }),
                                    `tok-val:${tok.id}`,
                                  )
                                }
                                placeholder="e.g. 0.5rem, 16px..."
                                className="qs-input !py-1 !px-2 !text-xs font-mono"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                aria-label="Token notes"
                                value={tok.notes ?? ''}
                                onChange={(e) =>
                                  mutateDs(
                                    (cur, counters) => ({
                                      counters,
                                      designSystem: {
                                        ...cur,
                                        tokens: cur.tokens.map((t) =>
                                          t.id === tok.id ? { ...t, notes: e.target.value } : t,
                                        ),
                                      },
                                    }),
                                    `tok-note:${tok.id}`,
                                  )
                                }
                                placeholder="Where to use..."
                                className="qs-input !py-1 !px-2 !text-xs"
                              />
                            </td>
                            <td className="py-2 pl-2 pr-3">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setPendingDelete({ id: tok.id, title: tok.name, kind: 'token' })}
                                  className="qs-btn qs-btn-danger !p-1"
                                  aria-label={`Delete token ${tok.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-2 border-t qs-border-subtle qs-surface-2/30">
                <button
                  type="button"
                  onClick={addToken}
                  className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Custom Token
                </button>
              </div>
            </section>
          </div>
        )}

        {/* --- RULES TAB --- */}
        {designTab === 'rules' && (
          <div className="max-w-4xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">Design Rules ({ds.rules.length})</h2>
                <p className="text-xs qs-muted">
                  Bulleted UI &amp; interaction guardrails. Type <code className="font-mono">@</code> to link shells, components, colors, tokens, or assets.
                </p>
              </div>
              <button type="button" onClick={addRule} className="qs-btn qs-btn-primary !text-xs">
                <Plus className="w-3.5 h-3.5" />
                Add Rule
              </button>
            </div>

            {ds.rules.length === 0 ? (
              <div className="qs-panel rounded-xl p-10 text-center text-sm qs-muted">
                No design rules yet. Click Add Rule to document visual and UX guidelines.
              </div>
            ) : (
              <div className="space-y-3">
                {ds.rules.map((rule, idx) => {
                  const dragItem = ruleReorder.getItemProps(rule.id, idx);
                  const isActive = editingRuleId === rule.id;
                  return (
                    <article
                      key={rule.id}
                      ref={dragItem.ref}
                      style={dragItem.style}
                      data-dragging={dragItem['data-dragging']}
                      data-rule-card={rule.id}
                      data-entity-target={rule.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setEditingRuleId(rule.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setEditingRuleId(rule.id);
                        }
                      }}
                      className={`group qs-panel rounded-xl p-4 cursor-pointer transition-colors min-w-0 ${
                        isActive
                          ? 'border-orange-400 bg-orange-500/10 ring-1 ring-orange-400/50'
                          : 'hover:border-cyan-500/50 hover:bg-cyan-500/5'
                      } ${dragItem.className}`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <DragHandle {...ruleReorder.getHandleProps(rule.id, idx)} className="mt-0.5" />
                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="text-sm font-semibold truncate">{rule.title || 'Untitled Rule'}</span>
                            <EntityBadge id={rule.id} idOnly />
                            <CopyLinkButton entityId={rule.id} />
                            <span className="px-2 py-0.5 rounded bg-slate-500/15 border qs-border-subtle text-[10px] font-medium qs-muted">
                              {rule.category ?? 'Layout'}
                            </span>
                          </div>
                          <div className="text-sm leading-relaxed min-w-0">
                            {rule.text.trim() ? (
                              <MarkdownText text={rule.text} />
                            ) : (
                              <span className="italic qs-muted text-xs">No rule text yet — click to edit</span>
                            )}
                          </div>
                        </div>
                        <Pencil
                          aria-hidden="true"
                          className={`w-3.5 h-3.5 mt-1 shrink-0 qs-muted transition-opacity ${
                            isActive ? 'opacity-100 text-orange-400' : 'opacity-40 group-hover:opacity-100 group-hover:text-cyan-400'
                          }`}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* --- ASSETS TAB --- */}
        {designTab === 'assets' && (
          <div className="max-w-5xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">Reference Assets ({ds.assets.length})</h2>
                <p className="text-xs qs-muted">
                  Upload SVG, PNG, JPG, WebP, GIF mockups, or interactive <code className="font-mono">.html</code> prototypes here, then link them to Shells, Components, or Design Rules.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs qs-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={optimizeRasters}
                    onChange={(e) => setOptimizeRasters(e.target.checked)}
                  />
                  Optimize rasters (max 1600px)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".svg,.png,.jpg,.jpeg,.webp,.gif,.html,.htm,image/*,text/html"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) handleFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="qs-btn qs-btn-primary !text-xs"
                >
                  <ImagePlus className="w-4 h-4" />
                  Upload Asset
                </button>
              </div>
            </div>

            {/* Drag-and-drop dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files) handleFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed p-5 text-center text-xs cursor-pointer transition-colors ${
                dragOver
                  ? 'border-fuchsia-400 bg-fuchsia-500/10'
                  : 'qs-border qs-muted hover:border-cyan-400'
              }`}
            >
              Drop SVG, PNG, JPG, WebP, GIF, or HTML Prototype files here — or click to browse. Saved offline inside your project and exported cleanly to <code className="font-mono">{assetPathForDocsDir('...', project.docsDir)}</code>.
            </div>

            {ds.assets.length === 0 ? (
              <div className="qs-panel rounded-xl p-8 text-center text-xs qs-muted italic">
                No reference assets uploaded yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {ds.assets.map((asset) => {
                  const isLarge = asset.byteSize > 2 * 1024 * 1024;
                  const htmlAsset = isHtmlAsset(asset);
                  return (
                    <article key={asset.id} data-entity-target={asset.id} className="qs-panel rounded-xl p-4 space-y-3 min-w-0">
                      <button
                        type="button"
                        data-asset-thumb={asset.id}
                        onClick={() => setLightboxAsset(asset)}
                        className="relative w-full h-44 rounded-lg border qs-border overflow-hidden qs-blueprint-bg flex items-center justify-center cursor-pointer hover:border-fuchsia-400 transition-colors"
                      >
                        {htmlAsset ? (
                          <>
                            <iframe
                              sandbox="allow-scripts"
                              srcDoc={decodeHtmlAssetContent(asset)}
                              title={asset.title}
                              tabIndex={-1}
                              className="w-[200%] h-[200%] origin-top-left scale-50 pointer-events-none bg-white border-0 absolute top-0 left-0"
                            />
                            <span className="relative z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/85 text-cyan-200 border border-cyan-400/50 text-[11px] font-semibold shadow">
                              <Code2 className="w-3.5 h-3.5" />
                              HTML Prototype — Click to Preview
                            </span>
                          </>
                        ) : (
                          <img
                            src={asset.dataUrl}
                            alt={asset.title}
                            className="max-w-full max-h-full object-contain"
                          />
                        )}
                      </button>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <input
                            type="text"
                            aria-label="Asset title"
                            value={asset.title}
                            onChange={(e) =>
                              mutateDs(
                                (cur, counters) => ({
                                  counters,
                                  designSystem: {
                                    ...cur,
                                    assets: cur.assets.map((a) =>
                                      a.id === asset.id ? { ...a, title: e.target.value } : a,
                                    ),
                                  },
                                }),
                                `ast-title:${asset.id}`,
                              )
                            }
                            className="qs-input font-semibold flex-1 min-w-0"
                          />
                          <EntityBadge id={asset.id} idOnly />
                          <CopyLinkButton entityId={asset.id} />
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingDelete({ id: asset.id, title: asset.title, kind: 'asset' })}
                          className="qs-btn qs-btn-danger !p-1.5"
                          aria-label={`Delete ${asset.id}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Select
                          ariaLabel="Asset kind"
                          size="xs"
                          value={asset.kind}
                          onChange={(val) =>
                            mutateDs((cur, counters) => ({
                              counters,
                              designSystem: {
                                ...cur,
                                assets: cur.assets.map((a) =>
                                  a.id === asset.id ? { ...a, kind: val as AssetKind } : a,
                                ),
                              },
                            }))
                          }
                          options={ASSET_KINDS.map((k) => ({ value: k, label: k }))}
                          className="!w-auto min-w-[130px]"
                        />
                        <span className="text-[11px] font-mono qs-muted flex items-center gap-1">
                          {isLarge && <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />}
                          {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ''}
                          {formatByteSize(asset.byteSize)}
                        </span>
                      </div>

                      <div className="text-[10px] font-mono qs-muted truncate">
                        export: {assetPathForDocsDir(assetExportFilename(asset), project.docsDir)}
                      </div>

                      <MentionInput
                        value={asset.notes ?? ''}
                        placeholder="Notes (supports @ID mentions)..."
                        onChange={(val) =>
                          mutateDs(
                            (cur, counters) => ({
                              counters,
                              designSystem: {
                                ...cur,
                                assets: cur.assets.map((a) =>
                                  a.id === asset.id ? { ...a, notes: val } : a,
                                ),
                              },
                            }),
                            `ast-note:${asset.id}`,
                          )
                        }
                      />

                      <BacklinksPanel entityId={asset.id} />
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <EditorDrawer
        open={editingRule !== null}
        onClose={() => setEditingRuleId(null)}
        eyebrow="Design Rule"
        title={editingRule?.title || 'Edit Rule'}
        badgeId={editingRule?.id}
        onDelete={
          editingRule
            ? () => setPendingDelete({ id: editingRule.id, title: editingRule.title, kind: 'rule' })
            : undefined
        }
        deleteLabel={editingRule ? `Delete ${editingRule.id}` : 'Delete rule'}
        onAddAnother={addRule}
        addAnotherLabel="Add Rule"
      >
        {editingRule && (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor="drawer-rule-title"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Title
              </label>
              <input
                id="drawer-rule-title"
                type="text"
                aria-label="Rule title"
                autoFocus
                value={editingRule.title}
                onChange={(e) =>
                  mutateDs(
                    (cur, counters) => ({
                      counters,
                      designSystem: {
                        ...cur,
                        rules: cur.rules.map((r) =>
                          r.id === editingRule.id ? { ...r, title: e.target.value } : r,
                        ),
                      },
                    }),
                    `rule-title:${editingRule.id}`,
                  )
                }
                className="qs-input font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                Category
              </span>
              <Select
                ariaLabel="Rule category"
                value={editingRule.category ?? 'Layout'}
                onChange={(val) =>
                  mutateDs((cur, counters) => ({
                    counters,
                    designSystem: {
                      ...cur,
                      rules: cur.rules.map((r) =>
                        r.id === editingRule.id ? { ...r, category: val } : r,
                      ),
                    },
                  }))
                }
                options={DEFAULT_TOKEN_CATEGORIES.map((c) => ({ value: c, label: c }))}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-rule-text"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Rule Details
              </label>
              <MentionTextarea
                id="drawer-rule-text"
                ariaLabel="Rule details"
                rows={6}
                value={editingRule.text}
                placeholder="Describe the rule (supports @ID mentions)..."
                onChange={(val) =>
                  mutateDs(
                    (cur, counters) => ({
                      counters,
                      designSystem: {
                        ...cur,
                        rules: cur.rules.map((r) =>
                          r.id === editingRule.id ? { ...r, text: val } : r,
                        ),
                      },
                    }),
                    `rule-text:${editingRule.id}`,
                  )
                }
              />
            </div>

            <BacklinksPanel entityId={editingRule.id} />
          </>
        )}
      </EditorDrawer>

      <SafeDeleteModal
        entityId={pendingDelete?.id ?? null}
        entityTitle={pendingDelete?.title}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
      <AssetLightbox asset={lightboxAsset} onClose={() => setLightboxAsset(null)} />
    </div>
  );
};
