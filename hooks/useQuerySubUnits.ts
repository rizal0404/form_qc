import { useQuery } from '@tanstack/react-query';
import { api } from '../services/apiProvider';

/** Fetch all sub-units. Cached for 5 minutes. */
export function useQuerySubUnits(unitId?: string | null) {
    return useQuery({
        queryKey: ['subUnits', unitId],
        queryFn: () => api.subUnits.getAll(),
        staleTime: 5 * 60 * 1000,
        enabled: unitId !== undefined,
    });
}
