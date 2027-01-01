import React from 'react';
import { useProjectStore } from '../store/ProjectStoreContext';
import type { UiUxTab } from '../model/types';
import { ShellDesigner } from '../components/wireframe/ShellDesigner';
import { ComponentDesigner } from '../components/wireframe/ComponentDesigner';
import { ClickThroughPreview } from '../components/wireframe/ClickThroughPreview';

export const UiUxView: React.FC = () => {
  const { uiuxTab, setUiuxTab } = useProjectStore();

  const tabs: Array<{ id: UiUxTab; label: string }> = [
    { id: 'shells', label: 'Shells' },
    { id: 'components', label: 'Components' },
    { id: 'preview', label: 'Click-Through Preview' },
  ];

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="shrink-0 px-4 py-2 border-b qs-border-subtle qs-panel flex items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border qs-border overflow-hidden">
          {tabs.map((tab) => {
            const active = uiuxTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setUiuxTab(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors min-h-[34px] ${
                  active
                    ? 'bg-cyan-600 text-white'
                    : 'qs-surface-2 qs-muted hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <span className="hidden sm:inline text-xs qs-muted">
          Coarse equal-square wireframes for layout, bindings &amp; navigation
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        {uiuxTab === 'shells' && <ShellDesigner />}
        {uiuxTab === 'components' && <ComponentDesigner />}
        {uiuxTab === 'preview' && <ClickThroughPreview />}
      </div>
    </div>
  );
};
