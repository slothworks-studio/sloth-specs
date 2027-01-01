import React from 'react';
import { ProjectStoreProvider, useProjectStore } from './store/ProjectStoreContext';
import { AppShell } from './components/layout/AppShell';
import { OverviewView } from './views/OverviewView';
import { TerminologyView } from './views/TerminologyView';
import { PagesView } from './views/PagesView';
import { ScriptsView } from './views/ScriptsView';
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

  if (!ready) {
    return (
      <div className="h-screen w-screen flex items-center justify-center qs-muted text-sm font-mono">
        Loading Sloth Specs...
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
  <ProjectStoreProvider>
    <ActiveScreen />
  </ProjectStoreProvider>
);

export default App;
