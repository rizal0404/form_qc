import { useQuery } from '@tanstack/react-query';
import { api } from '../services/apiProvider';

interface UseQueryRecordsOptions {
    sampleDefinitionId?: string | null;
    startDate?: Date;
    endDate?: Date;
    enabled?: boolean;
}

/** Fetch analysis records for a sample and date range. Short cache (1 min) since data changes frequently. */
export function useQueryRecords({ sampleDefinitionId, startDate, endDate, enabled = true }: UseQueryRecordsOptions = {}) {
    return useQuery({
        queryKey: ['records', sampleDefinitionId, startDate?.toISOString(), endDate?.toISOString()],
        queryFn: () => api.records.getRawByDateRange(sampleDefinitionId!, startDate!, endDate!),
        staleTime: 60 * 1000, // 1 minute
        enabled: enabled && !!sampleDefinitionId && !!startDate && !!endDate,
    });
}
