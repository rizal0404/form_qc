/**
 * useQueryMetadata — fetch all foundational metadata in one call.
 *
 * Returns plants, units, subUnits, samples, parameters, shifts from the API.
 * All results are cached by TanStack Query for 5 minutes.
 * Used by Dashboard, Report, and Sidebar tree components.
 */

import { useQuery } from '@tanstack/react-query';
import { api } from '../services/apiProvider';

export function useQueryMetadata() {
    const plants = useQuery({
        queryKey: ['plants'],
        queryFn: () => api.plants.getAll(),
        staleTime: 5 * 60 * 1000,
    });

    const units = useQuery({
        queryKey: ['units'],
        queryFn: () => api.units.getAll(),
        staleTime: 5 * 60 * 1000,
    });

    const subUnits = useQuery({
        queryKey: ['sub-units'],
        queryFn: () => api.subUnits.getAll(),
        staleTime: 5 * 60 * 1000,
    });

    const samples = useQuery({
        queryKey: ['samples'],
        queryFn: () => api.samples.getAll(),
        staleTime: 5 * 60 * 1000,
    });

    const parameters = useQuery({
        queryKey: ['parameters'],
        queryFn: () => api.parameters.getAll(),
        staleTime: 5 * 60 * 1000,
    });

    const shifts = useQuery({
        queryKey: ['shifts'],
        queryFn: () => api.org.getShifts(),
        staleTime: 10 * 60 * 1000,
    });

    const isLoading = plants.isLoading || units.isLoading || subUnits.isLoading ||
        samples.isLoading || parameters.isLoading || shifts.isLoading;

    const isError = plants.isError || units.isError || subUnits.isError ||
        samples.isError || parameters.isError || shifts.isError;

    return {
        plants: plants.data ?? [],
        units: units.data ?? [],
        subUnits: subUnits.data ?? [],
        samples: samples.data ?? [],
        parameters: parameters.data ?? [],
        shifts: shifts.data ?? [],
        isLoading,
        isError,
        refetch: () => {
            plants.refetch();
            units.refetch();
            subUnits.refetch();
            samples.refetch();
            parameters.refetch();
            shifts.refetch();
        },
    };
}
