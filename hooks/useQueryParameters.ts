import { useQuery } from '@tanstack/react-query';
import { api } from '../services/apiProvider';

/** Fetch all analysis parameters. Optionally filter by sampleDefinitionId. Cached 5 min. */
export function useQueryParameters(sampleDefinitionId?: string | null) {
    return useQuery({
        queryKey: ['parameters', sampleDefinitionId],
        queryFn: async () => {
            const all = await api.parameters.getAll();
            if (sampleDefinitionId) {
                return all.filter((p: any) => p.sample_definition_id === sampleDefinitionId);
            }
            return all;
        },
        staleTime: 5 * 60 * 1000,
        enabled: sampleDefinitionId !== undefined,
    });
}
