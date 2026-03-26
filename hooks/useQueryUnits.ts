import { useQuery } from '@tanstack/react-query';
import { api } from '../services/apiProvider';

/** Fetch all production units. Cached for 5 minutes. */
export function useQueryUnits(plantId?: string | null) {
    return useQuery({
        queryKey: ['units', plantId],
        queryFn: () => api.units.getAll(),
        staleTime: 5 * 60 * 1000,
        enabled: plantId !== undefined, // only fetch when plantId is known (can be null = all)
    });
}
