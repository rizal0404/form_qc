import { useQuery } from '@tanstack/react-query';
import { api } from '../services/apiProvider';

/** Fetch time settings from SystemProvider. Cached 30 minutes. */
export function useQuerySettings() {
    return useQuery({
        queryKey: ['settings'],
        queryFn: () => api.system.getTimeSettings(),
        staleTime: 30 * 60 * 1000,
    });
}
