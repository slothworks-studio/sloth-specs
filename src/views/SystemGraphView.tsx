import React from 'react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { InteractiveGraph } from '../components/common/InteractiveGraph';
import { DEFAULT_SYSTEM_GRAPH_KINDS } from '../engine/graphLayout';

export const SystemGraphView: React.FC = () => {
  const { project } = useProjectStore();

  return (
    <div className="h-full p-3 sm:p-4 flex flex-col min-h-0">
      <InteractiveGraph
        project={project}
        initialKinds={DEFAULT_SYSTEM_GRAPH_KINDS}
        title="System Overview Graph"
      />
    </div>
  );
};
