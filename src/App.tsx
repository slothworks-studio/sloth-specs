import React, { useEffect, useState } from 'react';
import { ProjectStoreProvider, useProjectStore } from './store/ProjectStoreContext';
import { AppShell } from './components/layout/AppShell';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { OverviewView } from './views/OverviewView';
import { TerminologyView } from './views/TerminologyView';
import { PagesView } from './views/PagesView';
import { ScriptsView } from './views/ScriptsView';
import { QueueView } from './views/QueueView';
import { SystemGraphView } from './views/SystemGraphView';
import { SchemasView } from './views/SchemasView';
import { ResourcesView } from './views/ResourcesView';
import { RolesView } from './views/RolesView';
import { FeaturesView } from './views/FeaturesView';
import { UiUxView } from './views/UiUxView';
import { DesignView } from './views/DesignView';
import { ModuleMapView } from './views/ModuleMapView';
import { HealthView } from './views/HealthView';
import { ExportView } from './views/ExportView';
import { EmptyProjectsView } from './views/EmptyProjectsView';

const ActiveScreen: React.FC = () => {
  const { ready, activeProject, activeNav } = useProjectStore();
  const [slowLoad, setSlowLoad] = useState(false);

  useEffect(() => {
    if (ready) {
      setSlowLoad(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowLoad(true), 4000);
    return () => window.clearTimeout(timer);
  }, [ready]);

  if (!ready) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center gap-4 p-6 qs-muted text-sm font-mono text-center">
        <div>Loading Sloth Specs...</div>
        {slowLoad && (
          <div className="max-w-sm rounded-xl border qs-border qs-panel p-4 space-y-3 font-sans text-xs">
            <p className="qs-muted leading-relaxed">
              Taking longer than expected? If another Sloth Specs tab or window is open, close it
              and reload.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="qs-btn qs-btn-primary !text-xs"
            >
              Reload Page
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <AppShell>
      {!activeProject ? (
        <EmptyProjectsView />
      ) : (
        <>
          {activeNav === 'overview' && <OverviewView />}
          {activeNav === 'terminology' && <TerminologyView />}
          {activeNav === 'pages' && <PagesView />}
          {activeNav === 'scripts' && <ScriptsView />}
          {activeNav === 'queue' && <QueueView />}
          {activeNav === 'graph' && <SystemGraphView />}
          {activeNav === 'schemas' && <SchemasView />}
          {activeNav === 'resources' && <ResourcesView />}
          {activeNav === 'roles' && <RolesView />}
          {activeNav === 'features' && <FeaturesView />}
          {activeNav === 'uiux' && <UiUxView />}
          {activeNav === 'design' && <DesignView />}
          {activeNav === 'modules' && <ModuleMapView />}
          {activeNav === 'health' && <HealthView />}
          {activeNav === 'export' && <ExportView />}
        </>
      )}
    </AppShell>
  );
};

export const App: React.FC = () => (
  <ErrorBoundary>
    <ProjectStoreProvider>
      <ActiveScreen />
    </ProjectStoreProvider>
  </ErrorBoundary>
);

export default App;
