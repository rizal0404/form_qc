import { useQuery } from '@tanstack/react-query';
import { api } from '../services/apiProvider';

/** Fetch all plants. Cached for 5 minutes. */
export function useQueryPlants() {
    return useQuery({
        queryKey: ['plants'],
        queryFn: () => api.plants.getAll(),
        staleTime: 5 * 60 * 1000,
    });
}
