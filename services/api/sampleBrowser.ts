import { supabase } from '../supabaseClient';
import { AnalysisRecord } from '../../types';

/**
 * SAMPLE BROWSER SERVICE
 * 
 * Provides search, update, and delete operations for analysis_records
 * with efficient filtering by date, shift, hour, plant, unit, sub-unit, sample name.
 */

export type ComparisonOperator = '>' | '<' | '=' | '>=' | '<=' | '!=';

export interface ParameterCondition {
    parameterCode: string;
    operator: ComparisonOperator;
    value: number;
}

export interface SampleSearchFilters {
    startDate?: Date;
    endDate?: Date;
    shift?: string;
    hour?: number;
    plantId?: string;
    unitId?: string;
    subUnitId?: string;
    sampleDefinitionId?: string;
    sampleName?: string;
    parameterCondition?: ParameterCondition;
    limit?: number;
    offset?: number;
}

export interface SearchResult {
    data: AnalysisRecord[];
    count: number;
}

export const sampleBrowserService = {
    /**
     * Search analysis_records with flexible filters
     * Joins with sample_definitions, sub_units, units to filter by hierarchy
     */
    searchRecords: async (filters: SampleSearchFilters): Promise<SearchResult> => {
        const {
            startDate,
            endDate,
            shift,
            hour,
            plantId,
            unitId,
            subUnitId,
            sampleDefinitionId,
            sampleName,
            parameterCondition,
            limit = 100,
            offset = 0
        } = filters;

        // Build query with sample_definition join for hierarchy filtering
        let query = supabase
            .from('analysis_records')
            .select(`
                *,
                sample_definitions!inner (
                    id,
                    name,
                    sub_unit_id,
                    sub_units!inner (
                        id,
                        name,
                        unit_id,
                        units!inner (
                            id,
                            name,
                            plant_id
                        )
                    )
                )
            `, { count: 'exact' });

        // Date range filter
        if (startDate) {
            query = query.gte('scheduled_time', startDate.toISOString());
        }
        if (endDate) {
            // Add 1 day to include the end date fully
            const endDatePlusOne = new Date(endDate);
            endDatePlusOne.setDate(endDatePlusOne.getDate() + 1);
            query = query.lt('scheduled_time', endDatePlusOne.toISOString());
        }

        // Shift filter
        if (shift) {
            query = query.eq('shift', shift);
        }

        // Plant filter (via nested join)
        if (plantId) {
            query = query.eq('sample_definitions.sub_units.units.plant_id', plantId);
        }

        // Unit filter
        if (unitId) {
            query = query.eq('sample_definitions.sub_units.unit_id', unitId);
        }

        // Sub-unit filter
        if (subUnitId) {
            query = query.eq('sample_definitions.sub_unit_id', subUnitId);
        }

        // Sample definition filter
        if (sampleDefinitionId) {
            query = query.eq('sample_definition_id', sampleDefinitionId);
        }

        // Sample name filter (partial match)
        if (sampleName) {
            query = query.ilike('sample_definitions.name', `%${sampleName}%`);
        }

        // Ordering and pagination - fetch more if we need to post-filter
        const fetchLimit = (hour !== undefined || parameterCondition) ? limit * 5 : limit;
        query = query
            .order('scheduled_time', { ascending: false })
            .range(offset, offset + fetchLimit - 1);

        const { data, error, count } = await query;

        if (error) {
            console.error('Search records error:', error);
            throw error;
        }

        let filteredData = data as AnalysisRecord[];

        // Post-filter by hour if specified
        if (hour !== undefined && hour !== null) {
            filteredData = filteredData.filter(record => {
                const recordHour = new Date(record.scheduled_time).getHours();
                return recordHour === hour;
            });
        }

        // Post-filter by parameter condition if specified
        if (parameterCondition) {
            const { parameterCode, operator, value } = parameterCondition;
            filteredData = filteredData.filter(record => {
                // Check both values and production_values
                const paramValue = record.values?.[parameterCode] ?? record.production_values?.[parameterCode];
                if (paramValue === null || paramValue === undefined) return false;

                switch (operator) {
                    case '>': return paramValue > value;
                    case '<': return paramValue < value;
                    case '=': return paramValue === value;
                    case '>=': return paramValue >= value;
                    case '<=': return paramValue <= value;
                    case '!=': return paramValue !== value;
                    default: return false;
                }
            });
        }

        // Apply limit after post-filtering
        const finalData = filteredData.slice(0, limit);

        return {
            data: finalData,
            count: parameterCondition || hour !== undefined ? filteredData.length : (count || 0)
        };
    },

    /**
     * Update an existing analysis record
     */
    updateRecord: async (id: string, updates: Partial<AnalysisRecord>): Promise<AnalysisRecord> => {
        // Remove readonly/computed fields
        const { sample_definitions, ...cleanUpdates } = updates as any;

        const { data, error } = await supabase
            .from('analysis_records')
            .update({
                ...cleanUpdates,
                updated_at: new Date().toISOString()
            })
            .eq('id', id)
            .select()
            .single();

        if (error) {
            console.error('Update record error:', error);
            throw error;
        }

        return data as AnalysisRecord;
    },

    /**
     * Delete an analysis record
     */
    deleteRecord: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('analysis_records')
            .delete()
            .eq('id', id);

        if (error) {
            console.error('Delete record error:', error);
            throw error;
        }
    },

    /**
     * Get a single record by ID with full sample definition info
     */
    getRecordById: async (id: string): Promise<AnalysisRecord | null> => {
        const { data, error } = await supabase
            .from('analysis_records')
            .select(`
                *,
                sample_definitions (
                    id,
                    name,
                    sub_unit_id,
                    sub_units (
                        id,
                        name,
                        unit_id,
                        units (
                            id,
                            name,
                            plant_id
                        )
                    )
                )
            `)
            .eq('id', id)
            .single();

        if (error) {
            if (error.code === 'PGRST116') return null; // Not found
            console.error('Get record by ID error:', error);
            throw error;
        }

        return data as AnalysisRecord;
    }
};
