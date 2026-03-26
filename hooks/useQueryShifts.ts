import { useQuery } from '@tanstack/react-query';
import { api } from '../services/apiProvider';

/** Fetch all shifts. Rare change — cached 30 minutes. */
export function useQueryShifts() {
    return useQuery({
        queryKey: ['shifts'],
        queryFn: () => api.organization.getShifts(),
        staleTime: 30 * 60 * 1000,
    });
}
