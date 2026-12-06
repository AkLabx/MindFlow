import { useQuery } from '@tanstack/react-query';
import { fetchPipelineMetrics } from '../services/pipelineMetricsService';
import { PipelineType } from '../constants/pipelineRegistry';
import { usePipelineStore } from '../stores/usePipelineStore';

export const useEnrichmentMetrics = () => {
    const selectedPipeline = usePipelineStore(s => s.selectedPipeline);

    return useQuery({
        queryKey: ['enrichment_metrics', selectedPipeline],
        queryFn: () => fetchPipelineMetrics(selectedPipeline),
        refetchInterval: () =>
            typeof document !== 'undefined' && document.hidden ? false : 15000, // Pause polling in background tabs
        retry: 2,
        staleTime: 5000
    });
};
