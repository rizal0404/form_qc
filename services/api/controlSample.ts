/**
 * Control Sample API Service
 * Provides CRUD operations and statistical calculations for control sample data
 */
import { supabase } from '../supabaseClient';
import type {
    ControlSampleType,
    ControlSampleParameter,
    ControlSampleTrueValue,
    ControlSampleRecord,
    ControlSampleConfig,
    ControlSampleStatistics,
    ControlSampleRecordInput,
    ControlSampleDateRange,
} from '../../types/controlSample';

// ============================================================================
// CONTROL SAMPLE TYPES CRUD
// ============================================================================

export const controlSampleTypeApi = {
    /**
     * Get all control sample types
     */
    getAll: async (): Promise<ControlSampleType[]> => {
        const { data, error } = await supabase
            .from('control_sample_types')
            .select('*')
            .order('display_order');
        if (error) throw error;
        return data || [];
    },

    /**
     * Get control sample types by plant
     */
    getByPlant: async (plantId: string): Promise<ControlSampleType[]> => {
        const { data, error } = await supabase
            .from('control_sample_types')
            .select('*')
            .eq('plant_id', plantId)
            .eq('is_active', true)
            .order('display_order');
        if (error) throw error;
        return data || [];
    },

    /**
     * Get single control sample type by ID
     */
    getById: async (id: string): Promise<ControlSampleType | null> => {
        const { data, error } = await supabase
            .from('control_sample_types')
            .select('*')
            .eq('id', id)
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Create new control sample type
     */
    create: async (type: Omit<ControlSampleType, 'id' | 'created_at' | 'updated_at'>): Promise<ControlSampleType> => {
        const { data, error } = await supabase
            .from('control_sample_types')
            .insert(type)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Update control sample type
     */
    update: async (id: string, updates: Partial<ControlSampleType>): Promise<ControlSampleType> => {
        const { data, error } = await supabase
            .from('control_sample_types')
            .update({ ...updates, updated_at: new Date().toISOString() })
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Delete control sample type
     */
    delete: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('control_sample_types')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },
};

// ============================================================================
// CONTROL SAMPLE PARAMETERS CRUD
// ============================================================================

export const controlSampleParameterApi = {
    /**
     * Get parameters by control sample type
     */
    getByType: async (typeId: string): Promise<ControlSampleParameter[]> => {
        const { data, error } = await supabase
            .from('control_sample_parameters')
            .select('*')
            .eq('control_sample_type_id', typeId)
            .eq('is_active', true)
            .order('order_index');
        if (error) throw error;
        return data || [];
    },

    /**
     * Create parameter
     */
    create: async (param: Omit<ControlSampleParameter, 'id' | 'created_at'>): Promise<ControlSampleParameter> => {
        const { data, error } = await supabase
            .from('control_sample_parameters')
            .insert(param)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Update parameter
     */
    update: async (id: string, updates: Partial<ControlSampleParameter>): Promise<ControlSampleParameter> => {
        const { data, error } = await supabase
            .from('control_sample_parameters')
            .update(updates)
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Delete parameter
     */
    delete: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('control_sample_parameters')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },

    /**
     * Bulk create parameters
     */
    bulkCreate: async (params: Omit<ControlSampleParameter, 'id' | 'created_at'>[]): Promise<ControlSampleParameter[]> => {
        const { data, error } = await supabase
            .from('control_sample_parameters')
            .insert(params)
            .select();
        if (error) throw error;
        return data || [];
    },
};

// ============================================================================
// TRUE VALUES CRUD
// ============================================================================

export const controlSampleTrueValueApi = {
    /**
     * Get all true values for a control sample type
     */
    getByType: async (typeId: string): Promise<ControlSampleTrueValue[]> => {
        const { data, error } = await supabase
            .from('control_sample_true_values')
            .select('*')
            .eq('control_sample_type_id', typeId)
            .order('effective_date', { ascending: false });
        if (error) throw error;
        return data || [];
    },

    /**
     * Get active true value (current date falls within effective_date and end_date)
     */
    getActive: async (typeId: string, date?: string): Promise<ControlSampleTrueValue | null> => {
        const targetDate = date || new Date().toISOString().split('T')[0];
        const { data, error } = await supabase
            .from('control_sample_true_values')
            .select('*')
            .eq('control_sample_type_id', typeId)
            .lte('effective_date', targetDate)
            .or(`end_date.is.null,end_date.gte.${targetDate}`)
            .order('effective_date', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (error) throw error;
        return data;
    },

    /**
     * Get all true values that overlap with a date range.
     * Returns all true values where: effective_date <= endDate AND (end_date IS NULL OR end_date >= startDate)
     */
    getByDateRange: async (typeId: string, startDate: string, endDate: string): Promise<ControlSampleTrueValue[]> => {
        const { data, error } = await supabase
            .from('control_sample_true_values')
            .select('*')
            .eq('control_sample_type_id', typeId)
            .lte('effective_date', endDate)
            .or(`end_date.is.null,end_date.gte.${startDate}`)
            .order('effective_date', { ascending: true });
        if (error) throw error;
        return data || [];
    },

    /**
     * Create true value
     */
    create: async (trueValue: Omit<ControlSampleTrueValue, 'id' | 'created_at' | 'updated_at'>): Promise<ControlSampleTrueValue> => {
        const { data, error } = await supabase
            .from('control_sample_true_values')
            .insert(trueValue)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Update true value
     */
    update: async (id: string, updates: Partial<ControlSampleTrueValue>): Promise<ControlSampleTrueValue> => {
        const { data, error } = await supabase
            .from('control_sample_true_values')
            .update({ ...updates, updated_at: new Date().toISOString() })
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Delete true value
     */
    delete: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('control_sample_true_values')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },
};

// ============================================================================
// CONTROL SAMPLE RECORDS CRUD
// ============================================================================

export const controlSampleRecordApi = {
    /**
     * Get records by control sample type
     */
    getByType: async (typeId: string): Promise<ControlSampleRecord[]> => {
        const { data, error } = await supabase
            .from('control_sample_records')
            .select('*')
            .eq('control_sample_type_id', typeId)
            .order('analysis_date', { ascending: false });
        if (error) throw error;
        return data || [];
    },

    /**
     * Get records by date range
     */
    getByDateRange: async (
        typeId: string,
        dateRange: ControlSampleDateRange
    ): Promise<ControlSampleRecord[]> => {
        const { data, error } = await supabase
            .from('control_sample_records')
            .select('*')
            .eq('control_sample_type_id', typeId)
            .gte('analysis_date', dateRange.startDate)
            .lte('analysis_date', dateRange.endDate)
            .order('analysis_date');
        if (error) throw error;
        return data || [];
    },

    /**
     * Get single record by ID
     */
    getById: async (id: string): Promise<ControlSampleRecord | null> => {
        const { data, error } = await supabase
            .from('control_sample_records')
            .select('*')
            .eq('id', id)
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Get record by date
     */
    getByDate: async (typeId: string, date: string): Promise<ControlSampleRecord | null> => {
        const { data, error } = await supabase
            .from('control_sample_records')
            .select('*')
            .eq('control_sample_type_id', typeId)
            .eq('analysis_date', date)
            .maybeSingle();
        if (error) throw error;
        return data;
    },

    /**
     * Create or update record (upsert by date)
     */
    upsert: async (record: ControlSampleRecordInput): Promise<ControlSampleRecord> => {
        const { data, error } = await supabase
            .from('control_sample_records')
            .upsert(record, { onConflict: 'control_sample_type_id, analysis_date' })
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Create record
     */
    create: async (record: ControlSampleRecordInput): Promise<ControlSampleRecord> => {
        const { data, error } = await supabase
            .from('control_sample_records')
            .insert(record)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Update record
     */
    update: async (id: string, updates: Partial<ControlSampleRecord>): Promise<ControlSampleRecord> => {
        const { data, error } = await supabase
            .from('control_sample_records')
            .update({ ...updates, updated_at: new Date().toISOString() })
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Delete record
     */
    delete: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('control_sample_records')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },
};

// ============================================================================
// CONTROL SAMPLE CONFIG CRUD
// ============================================================================

export const controlSampleConfigApi = {
    /**
     * Get config by control sample type
     */
    getByType: async (typeId: string): Promise<ControlSampleConfig[]> => {
        const { data, error } = await supabase
            .from('control_sample_config')
            .select('*')
            .eq('control_sample_type_id', typeId);
        if (error) throw error;
        return data || [];
    },

    /**
     * Get config for specific parameter
     */
    getByParameter: async (typeId: string, parameterCode: string): Promise<ControlSampleConfig | null> => {
        const { data, error } = await supabase
            .from('control_sample_config')
            .select('*')
            .eq('control_sample_type_id', typeId)
            .eq('parameter_code', parameterCode)
            .maybeSingle();
        if (error) throw error;
        return data;
    },

    /**
     * Save config (upsert)
     */
    save: async (config: Omit<ControlSampleConfig, 'id' | 'created_at' | 'updated_at'>): Promise<ControlSampleConfig> => {
        const { data, error } = await supabase
            .from('control_sample_config')
            .upsert(
                { ...config, updated_at: new Date().toISOString() },
                { onConflict: 'control_sample_type_id, parameter_code' }
            )
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    /**
     * Bulk save configs
     */
    bulkSave: async (configs: Omit<ControlSampleConfig, 'id' | 'created_at' | 'updated_at'>[]): Promise<ControlSampleConfig[]> => {
        const withTimestamp = configs.map(c => ({
            ...c,
            updated_at: new Date().toISOString()
        }));
        const { data, error } = await supabase
            .from('control_sample_config')
            .upsert(withTimestamp, { onConflict: 'control_sample_type_id, parameter_code' })
            .select();
        if (error) throw error;
        return data || [];
    },

    /**
     * Delete config
     */
    delete: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('control_sample_config')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },
};

// ============================================================================
// STATISTICAL CALCULATIONS
// ============================================================================

export const controlSampleStatsApi = {
    /**
     * Calculate statistics for a parameter from records
     */
    calculateStatistics: (
        records: ControlSampleRecord[],
        parameterCode: string,
        trueValue?: number
    ): ControlSampleStatistics | null => {
        // Extract non-null values for the parameter
        const values = records
            .map(r => r.values[parameterCode])
            .filter((v): v is number => v !== null && v !== undefined && !isNaN(v));

        if (values.length === 0) {
            return null;
        }

        const count = values.length;
        const sum = values.reduce((acc, v) => acc + v, 0);
        const average = sum / count;

        // Sample standard deviation (n-1)
        const squaredDiffs = values.map(v => Math.pow(v - average, 2));
        const variance = count > 1
            ? squaredDiffs.reduce((acc, v) => acc + v, 0) / (count - 1)
            : 0;
        const stdDev = Math.sqrt(variance);

        // Precision (3 * StdDev)
        const precision = 3 * stdDev;

        // Bias (TrueValue - Average)
        const bias = trueValue !== undefined ? trueValue - average : 0;

        const min = Math.min(...values);
        const max = Math.max(...values);

        return {
            parameterCode,
            average: Number(average.toFixed(4)),
            stdDev: Number(stdDev.toFixed(4)),
            precision: Number(precision.toFixed(4)),
            bias: Number(bias.toFixed(4)),
            count,
            min: Number(min.toFixed(4)),
            max: Number(max.toFixed(4)),
            trueValue,
        };
    },

    /**
     * Calculate all parameter statistics for a set of records
     */
    calculateAllStatistics: (
        records: ControlSampleRecord[],
        parameters: ControlSampleParameter[],
        trueValues?: Record<string, number>
    ): ControlSampleStatistics[] => {
        return parameters
            .map(param =>
                controlSampleStatsApi.calculateStatistics(
                    records,
                    param.code,
                    trueValues?.[param.code]
                )
            )
            .filter((stat): stat is ControlSampleStatistics => stat !== null);
    },
};

// ============================================================================
// LOI CONVERSION UTILITIES
// ============================================================================

export const loiConversionApi = {
    /**
     * Convert from LOI-free (Ignited) basis to Dry Basis
     * Formula: X_DB = X_IF × ((100 - LOI) / 100)
     * 
     * @param valueIgnited - Value on ignited/LOI-free basis (%)
     * @param loi - Loss on Ignition (%)
     * @returns Value on dry basis (%)
     */
    ignitedToDryBasis: (valueIgnited: number, loi: number): number => {
        return valueIgnited * ((100 - loi) / 100);
    },

    /**
     * Convert from Dry Basis to LOI-free (Ignited) basis
     * Formula: X_IF = X_DB / ((100 - LOI) / 100)
     * 
     * @param valueDryBasis - Value on dry basis (%)
     * @param loi - Loss on Ignition (%)
     * @returns Value on ignited/LOI-free basis (%)
     */
    dryBasisToIgnited: (valueDryBasis: number, loi: number): number => {
        return valueDryBasis / ((100 - loi) / 100);
    },

    /**
     * Convert all oxide values from ignited to dry basis
     */
    convertAllToDryBasis: (
        values: Record<string, number>,
        loi: number,
        excludeKeys: string[] = ['LOI']
    ): Record<string, number> => {
        const result: Record<string, number> = {};
        for (const [key, value] of Object.entries(values)) {
            if (excludeKeys.includes(key)) {
                result[key] = value;
            } else {
                result[key] = loiConversionApi.ignitedToDryBasis(value, loi);
            }
        }
        return result;
    },
};

// ============================================================================
// COMBINED API EXPORT
// ============================================================================

export const controlSampleApi = {
    types: controlSampleTypeApi,
    parameters: controlSampleParameterApi,
    trueValues: controlSampleTrueValueApi,
    records: controlSampleRecordApi,
    config: controlSampleConfigApi,
    stats: controlSampleStatsApi,
    loiConversion: loiConversionApi,
};
