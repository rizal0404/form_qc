import { supabase } from '../supabaseClient';
import {
    NcqrConfig,
    NcqrParameter,
    NcqrUserAssignment,
    NcqrIncident,
    NcqrIncidentDetail,
    NcqrFilter
} from '../../types/ncqr';

export const ncqrService = {
    /**
     * Get list of incidents with filters, sorting, and joins
     */
    getIncidents: async (filter: NcqrFilter): Promise<NcqrIncident[]> => {
        let query = supabase
            .from('ncqr_incidents')
            .select(`
                *,
                plant:plants(id, name),
                unit:units(id, name),
                sub_unit:sub_units(id, name),
                details:ncqr_incident_details(*)
            `)
            .order('created_at', { ascending: false });

        if (filter.plantId) {
            query = query.eq('plant_id', filter.plantId);
        }
        if (filter.unitId) {
            query = query.eq('unit_id', filter.unitId);
        }
        if (filter.status && filter.status.length > 0) {
            query = query.in('status', filter.status);
        }
        if (filter.ncqrType) {
            query = query.eq('ncqr_type', filter.ncqrType);
        }

        const { data, error } = await query;
        if (error) throw error;

        // Apply manual client-side date filters if provided
        let results = (data || []).map((d: any) => ({
            ...d,
            plant_name: d.plant?.name,
            unit_name: d.unit?.name,
            sub_unit_name: d.sub_unit?.name,
            // mapping sub_unit name as product_name for display in table
            product_name: d.sub_unit?.name,
            details: (d.details || []).sort(
                (a: any, b: any) => new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime()
            )
        }));

        if (filter.dateFrom) {
            results = results.filter(r => r.created_at >= filter.dateFrom!);
        }
        if (filter.dateTo) {
            results = results.filter(r => r.created_at <= filter.dateTo!);
        }

        if (filter.search) {
            const term = filter.search.toLowerCase();
            results = results.filter(r => 
                (r.incident_number && r.incident_number.toLowerCase().includes(term)) ||
                (r.plant_name && r.plant_name.toLowerCase().includes(term)) ||
                (r.unit_name && r.unit_name.toLowerCase().includes(term)) ||
                (r.sub_unit_name && r.sub_unit_name.toLowerCase().includes(term))
            );
        }

        return results;
    },

    /**
     * Get incident detailed data by id, including incident details (multi-line details)
     */
    getIncidentById: async (id: string): Promise<NcqrIncident> => {
        const { data: incident, error: incError } = await supabase
            .from('ncqr_incidents')
            .select(`
                *,
                plant:plants(id, name),
                unit:units(id, name),
                sub_unit:sub_units(id, name)
            `)
            .eq('id', id)
            .single();

        if (incError) throw incError;

        const { data: details, error: detError } = await supabase
            .from('ncqr_incident_details')
            .select('*')
            .eq('incident_id', id)
            .order('scheduled_time', { ascending: true });

        if (detError) throw detError;

        return {
            ...incident,
            plant_name: incident.plant?.name,
            unit_name: incident.unit?.name,
            sub_unit_name: incident.sub_unit?.name,
            product_name: incident.sub_unit?.name,
            details: details || []
        };
    },

    /**
     * Submit response (analisa, tindakan, pencegahan) by receiver user
     */
    updateResponse: async (
        id: string,
        data: { analisa: string; tindakan: string; pencegahan: string; response_by: string }
    ): Promise<void> => {
        const { error } = await supabase
            .from('ncqr_incidents')
            .update({
                analisa: data.analisa,
                tindakan: data.tindakan,
                pencegahan: data.pencegahan,
                response_by: data.response_by,
                response_at: new Date().toISOString(),
                status: 'resolved'
            })
            .eq('id', id);

        if (error) throw error;
    },

    /**
     * Verify and close incident by issuer user
     */
    verifyAndClose: async (
        id: string,
        data: { verifikasi: string; verified_by: string }
    ): Promise<void> => {
        const { error } = await supabase
            .from('ncqr_incidents')
            .update({
                verifikasi: data.verifikasi,
                verified_by: data.verified_by,
                verified_at: new Date().toISOString(),
                closed_at: new Date().toISOString(),
                status: 'closed'
            })
            .eq('id', id);

        if (error) throw error;
    },

    // ==========================================
    // CONFIGURATION TAB API METHODS
    // ==========================================

    /**
     * Get NCQR Config per Plant
     */
    getConfig: async (plantId: string): Promise<NcqrConfig | null> => {
        const { data, error } = await supabase
            .from('ncqr_config')
            .select('*')
            .eq('plant_id', plantId)
            .maybeSingle();

        if (error) throw error;
        return data;
    },

    /**
     * Upsert NCQR Config
     */
    upsertConfig: async (config: Partial<NcqrConfig>): Promise<void> => {
        const { error } = await supabase
            .from('ncqr_config')
            .upsert({
                plant_id: config.plant_id,
                minor1_hours: config.minor1_hours,
                minor2_hours: config.minor2_hours,
                mayor_hours: config.mayor_hours,
                eqr_hours: config.eqr_hours,
                is_active: config.is_active ?? true
            }, { onConflict: 'plant_id' });

        if (error) throw error;
    },

    /**
     * Get assigned parameters
     */
    getParameters: async (subUnitId?: string): Promise<NcqrParameter[]> => {
        let query = supabase
            .from('ncqr_parameters')
            .select(`
                *,
                sub_unit:sub_units(id, name),
                parameter:parameters(id, name, code)
            `);

        if (subUnitId) {
            query = query.eq('sub_unit_id', subUnitId);
        }

        const { data, error } = await query;
        if (error) throw error;

        return (data || []).map((d: any) => ({
            id: d.id,
            sub_unit_id: d.sub_unit_id,
            parameter_id: d.parameter_id,
            is_active: d.is_active,
            created_at: d.created_at,
            parameter_name: d.parameter?.name,
            parameter_code: d.parameter?.code,
            sub_unit_name: d.sub_unit?.name
        }));
    },

    /**
     * Assign parameter to NCQR
     */
    assignParameter: async (subUnitId: string, parameterId: string): Promise<void> => {
        const { error } = await supabase
            .from('ncqr_parameters')
            .insert({
                sub_unit_id: subUnitId,
                parameter_id: parameterId,
                is_active: true
            });

        if (error) throw error;
    },

    /**
     * Remove parameter assignment
     */
    removeParameter: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('ncqr_parameters')
            .delete()
            .eq('id', id);

        if (error) throw error;
    },

    /**
     * Get user assignments for issuer / receiver
     */
    getUserAssignments: async (plantId: string): Promise<NcqrUserAssignment[]> => {
        const { data, error } = await supabase
            .from('ncqr_user_assignments')
            .select(`
                *,
                plant:plants(id, name),
                unit:units(id, name),
                user:user_profiles(id, full_name)
            `)
            .eq('plant_id', plantId);

        if (error) throw error;

        return (data || []).map((d: any) => ({
            id: d.id,
            plant_id: d.plant_id,
            unit_id: d.unit_id,
            user_id: d.user_id,
            role: d.role,
            is_active: d.is_active,
            created_at: d.created_at,
            user_name: d.user?.full_name,
            plant_name: d.plant?.name,
            unit_name: d.unit?.name
        }));
    },

    /**
     * Upsert user assignment
     */
    upsertUserAssignment: async (assignment: Partial<NcqrUserAssignment>): Promise<void> => {
        const { error } = await supabase
            .from('ncqr_user_assignments')
            .upsert({
                plant_id: assignment.plant_id,
                unit_id: assignment.unit_id,
                user_id: assignment.user_id,
                role: assignment.role,
                is_active: assignment.is_active ?? true
            }, { onConflict: 'plant_id,unit_id,user_id,role' });

        if (error) throw error;
    },

    /**
     * Remove user assignment
     */
    removeUserAssignment: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('ncqr_user_assignments')
            .delete()
            .eq('id', id);

        if (error) throw error;
    }
};
