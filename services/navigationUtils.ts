import { AnalysisRecord, SampleDefinition, Shift, ProductionUnit, SubUnit } from '../types';

/**
 * flattens the hierarchy of Units -> SubUnits -> Samples into a single ordered list
 * This defines the "Up/Down" navigation order.
 */
export const getOrderedSamples = (
    units: ProductionUnit[],
    subUnits: SubUnit[],
    samples: SampleDefinition[]
): SampleDefinition[] => {
    const ordered: SampleDefinition[] = [];

    // Sort units by name (or an order field if available, assuming name for now)
    const sortedUnits = [...units].sort((a, b) => a.name.localeCompare(b.name));

    sortedUnits.forEach(unit => {
        // Find subunits for this unit
        const unitSubUnits = subUnits
            .filter(su => su.unit_id === unit.id)
            .sort((a, b) => a.name.localeCompare(b.name));

        unitSubUnits.forEach(subUnit => {
            // Find samples for this subunit
            const unitSamples = samples
                .filter(s => s.sub_unit_id === subUnit.id && s.is_active !== false)
                .sort((a, b) => (a.display_order || 999) - (b.display_order || 999));

            ordered.push(...unitSamples);
        });
    });

    return ordered;
};

/**
 * Calculates the next/previous time slot for strict interval-based samples.
 */
export const getNavigateTimeSlot = (
    currentRecord: AnalysisRecord,
    sample: SampleDefinition,
    direction: 'prev' | 'next'
): Date => {
    const current = new Date(currentRecord.scheduled_time);
    const interval = sample.schedule_interval_hours || 1;

    // Create new date object
    const target = new Date(current);

    if (direction === 'next') {
        target.setHours(target.getHours() + interval);
    } else {
        target.setHours(target.getHours() - interval);
    }

    return target;
};

/**
 * Finds the next/previous sample in the ordered list.
 */
export const getNavigateSample = (
    currentSample: SampleDefinition,
    orderedSamples: SampleDefinition[],
    direction: 'up' | 'down'
): SampleDefinition | null => {
    const currentIndex = orderedSamples.findIndex(s => s.id === currentSample.id);
    if (currentIndex === -1) return null;

    if (direction === 'down') {
        // Next sample
        return orderedSamples[currentIndex + 1] || null;
    } else {
        // Previous sample
        return orderedSamples[currentIndex - 1] || null;
    }
};
