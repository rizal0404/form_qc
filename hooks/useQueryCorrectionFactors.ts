import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/apiProvider';
import { CorrectionFactor } from '../types';

/**
 * Query key factory for correction factors
 */
const correctionFactorKeys = {
    all: ['correction-factors'] as const,
    byParams: (parameterIds: string[]) => ['correction-factors', 'by-params', parameterIds] as const,
    activeByParams: (parameterIds: string[]) => ['correction-factors', 'active', parameterIds] as const,
};

/**
 * Fetch active correction factors for specific parameter IDs.
 * Used in display components (AnalysisModal, SpreadsheetView, Report, TrendsView).
 * Cached for 5 minutes.
 */
export function useQueryCorrectionFactors(parameterIds?: string[]) {
    return useQuery({
        queryKey: correctionFactorKeys.activeByParams(parameterIds || []),
        queryFn: () => api.correctionFactors.getActiveByParameterIds(parameterIds || []),
        staleTime: 5 * 60 * 1000,
        enabled: !!parameterIds && parameterIds.length > 0,
    });
}

/**
 * Fetch all correction factors (active & inactive) for specific parameter IDs.
 * Used in the CorrectionFactorConfig component.
 */
export function useQueryCorrectionFactorsByParams(parameterIds?: string[]) {
    return useQuery({
        queryKey: correctionFactorKeys.byParams(parameterIds || []),
        queryFn: () => api.correctionFactors.getByParameterIds(parameterIds || []),
        staleTime: 2 * 60 * 1000,
        enabled: !!parameterIds && parameterIds.length > 0,
    });
}

/**
 * Mutation: upsert a correction factor
 */
export function useMutateCorrectionFactor() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (factor: Partial<CorrectionFactor>) => api.correctionFactors.upsert(factor),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: correctionFactorKeys.all });
        },
    });
}

/**
 * Mutation: toggle a correction factor's active status
 */
export function useToggleCorrectionFactor() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
            api.correctionFactors.toggleActive(id, isActive),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: correctionFactorKeys.all });
        },
    });
}

/**
 * Mutation: delete a correction factor
 */
export function useDeleteCorrectionFactor() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => api.correctionFactors.delete(id),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: correctionFactorKeys.all });
        },
    });
}
