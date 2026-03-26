import { useQuery } from '@tanstack/react-query';
import { api } from '../services/apiProvider';

/** Fetch all sample definitions. Cached for 5 minutes. */
export function useQuerySamples(subUnitId?: string | null) {
    return useQuery({
        queryKey: ['samples', subUnitId],
        queryFn: async () => {
            const all = await api.sampleDefinitions.getAll();
            if (subUnitId) {
                return all.filter((s: any) => s.sub_unit_id === subUnitId);
            }
            return all;
        },
        staleTime: 5 * 60 * 1000,
        enabled: subUnitId !== undefined,
    });
}
