import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

// Setup CORS headers
Deno.serve(async (req) => {
    const corsHeaders = buildCorsHeaders(req);

    // Handle CORS preflight requests
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    if (req.method !== 'POST') {
        return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
    }

    const access = await requirePrivilegedAccess(req, { roles: ['admin', 'manager'], allowCron: true });
    if (!access.ok) return access.response;

    try {
        const supabase = createClient(
            Deno.env.get("SUPABASE_URL")!,
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        );

        // 1. Fetch all active ncqr_parameters
        const { data: ncqrParams, error: paramError } = await supabase
            .from('ncqr_parameters')
            .select(`
                id,
                sub_unit_id,
                parameter_id,
                sub_unit:sub_units(id, name, unit:units(id, name, plant:plants(id, name))),
                parameter:parameters(id, name, code)
            `)
            .eq('is_active', true);

        if (paramError) throw paramError;
        if (!ncqrParams || ncqrParams.length === 0) {
            return new Response(JSON.stringify({ message: "No active NCQR parameters configured." }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 200
            });
        }

        const results: Array<any> = [];

        // Group parameters by sub_unit to fetch records efficiently
        const subUnitParams: Record<string, typeof ncqrParams> = {};
        ncqrParams.forEach(p => {
            if (!subUnitParams[p.sub_unit_id]) subUnitParams[p.sub_unit_id] = [];
            subUnitParams[p.sub_unit_id].push(p);
        });

        // 2. Process each sub-unit
        for (const [subUnitId, params] of Object.entries(subUnitParams)) {
            // Get plant ID from first param
            const plantId = params[0].sub_unit?.unit?.plant?.id;
            if (!plantId) continue;

            // Fetch NCQR Config for this plant
            const { data: config } = await supabase
                .from('ncqr_config')
                .select('*')
                .eq('plant_id', plantId)
                .maybeSingle();

            // Thresholds (defaults if not configured)
            const minor1Hours = config?.minor1_hours ?? 3;
            const minor2Hours = config?.minor2_hours ?? 6;
            const mayorHours = config?.mayor_hours ?? 12;
            const eqrHours = config?.eqr_hours ?? 24;

            // Fetch last 30 hours of analysis_records for this sub-unit
            // Direct connection to sub-unit is via sample_definitions
            const { data: sampleDefs } = await supabase
                .from('sample_definitions')
                .select('id')
                .eq('sub_unit_id', subUnitId)
                .eq('is_active', true);

            const sampleIds = sampleDefs?.map(s => s.id) || [];
            if (sampleIds.length === 0) continue;

            // Get records
            const { data: records, error: recError } = await supabase
                .from('analysis_records')
                .select('id, scheduled_time, values')
                .in('sample_definition_id', sampleIds)
                .order('scheduled_time', { ascending: false })
                .limit(30);

            if (recError || !records || records.length === 0) continue;

            // For each parameter of this sub-unit, check for out-of-spec
            for (const p of params) {
                const paramCode = p.parameter?.code;
                const paramId = p.parameter_id;
                if (!paramCode) continue;

                // Fetch quality target (standard category) for this parameter
                const { data: target } = await supabase
                    .from('quality_targets')
                    .select('min_value, max_value')
                    .eq('parameter_id', paramId)
                    .eq('target_category', 'standard')
                    .maybeSingle();

                if (!target) continue;

                const minVal = target.min_value;
                const maxVal = target.max_value;

                // Helper to check if a value is out of spec
                const isOutSpec = (val: any) => {
                    if (val === null || val === undefined) return false;
                    const num = Number(val);
                    if (isNaN(num)) return false;
                    if (minVal !== null && num < minVal) return true;
                    if (maxVal !== null && num > maxVal) return true;
                    return false;
                };

                // Find consecutive out-of-spec records scanning backwards (newest first)
                const consecutiveOutspecs: Array<{ recordId: string; scheduledTime: string; value: number }> = [];
                let isConsecutive = true;

                for (let i = 0; i < records.length; i++) {
                    const rec = records[i];
                    const val = rec.values?.[paramCode];

                    if (isOutSpec(val)) {
                        consecutiveOutspecs.push({
                            recordId: rec.id,
                            scheduledTime: rec.scheduled_time,
                            value: Number(val)
                        });
                    } else {
                        // Break consecutiveness if not out of spec
                        isConsecutive = false;
                        break;
                    }
                }

                // If the latest record is NOT out of spec, then consecutive count is 0
                if (consecutiveOutspecs.length === 0) {
                    continue;
                }

                // Calculate duration in hours
                const newestTime = new Date(consecutiveOutspecs[0].scheduledTime);
                const oldestTime = new Date(consecutiveOutspecs[consecutiveOutspecs.length - 1].scheduledTime);
                // Difference in hours plus 1 hour (representing the first outspec's slot)
                const diffMs = newestTime.getTime() - oldestTime.getTime();
                const consecutiveHours = Math.round(diffMs / (1000 * 60 * 60)) + 1;

                // Determine level based on thresholds
                let level: 'MINOR 1' | 'MINOR 2' | 'MAYOR' | 'EQR' | null = null;
                if (consecutiveHours >= eqrHours) {
                    level = 'EQR';
                } else if (consecutiveHours >= mayorHours) {
                    level = 'MAYOR';
                } else if (consecutiveHours >= minor2Hours) {
                    level = 'MINOR 2';
                } else if (consecutiveHours >= minor1Hours) {
                    level = 'MINOR 1';
                }

                if (!level) continue;

                // Check if an active incident already exists for this parameter + sub-unit
                // Note: detail search links incident_id to parameter_id
                const { data: existingIncidents } = await supabase
                    .from('ncqr_incidents')
                    .select(`
                        *,
                        details:ncqr_incident_details(*)
                    `)
                    .eq('sub_unit_id', subUnitId)
                    .eq('status', 'in_progress');

                // Filter active incident that contains this parameter
                const activeIncident = existingIncidents?.find(inc => 
                    inc.details?.some((d: any) => d.parameter_id === paramId)
                );

                if (activeIncident) {
                    // INCIDENT EXISTS: Update and escalate if level increased
                    const oldLevel = activeIncident.ncqr_type;
                    const levelPrecedence = { 'MINOR 1': 1, 'MINOR 2': 2, 'MAYOR': 3, 'EQR': 4 };
                    
                    const isLevelIncreased = levelPrecedence[level] > levelPrecedence[oldLevel as keyof typeof levelPrecedence];

                    // Update main incident fields
                    const updates: Record<string, any> = {
                        consecutive_hours: consecutiveHours,
                        last_outspec_time: newestTime.toISOString(),
                        updated_at: new Date().toISOString()
                    };

                    if (isLevelIncreased) {
                        updates.ncqr_type = level;
                    }

                    await supabase
                        .from('ncqr_incidents')
                        .update(updates)
                        .eq('id', activeIncident.id);

                    // Add new out-of-spec details
                    const existingTimes = new Set(activeIncident.details?.map((d: any) => d.scheduled_time));
                    
                    const newDetails = consecutiveOutspecs
                        .filter(o => !existingTimes.has(o.scheduledTime))
                        .map(o => ({
                            incident_id: activeIncident.id,
                            parameter_id: paramId,
                            parameter_name: `${p.parameter?.name}(${paramCode})`,
                            component_code: paramCode,
                            scheduled_time: o.scheduledTime,
                            actual_value: o.value,
                            target_min: minVal,
                            target_max: maxVal,
                            analysis_record_id: o.recordId
                        }));

                    if (newDetails.length > 0) {
                        await supabase
                            .from('ncqr_incident_details')
                            .insert(newDetails);
                    }

                    // Log escalation if level changed
                    if (isLevelIncreased) {
                        await supabase
                            .from('ncqr_escalation_log')
                            .insert({
                                incident_id: activeIncident.id,
                                from_type: oldLevel,
                                to_type: level,
                                consecutive_hours: consecutiveHours
                            });
                    }

                    results.push({
                        subUnit: p.sub_unit?.name,
                        parameter: paramCode,
                        action: "escalated/updated",
                        incidentId: activeIncident.id,
                        level: level,
                        consecutiveHours: consecutiveHours
                    });

                } else {
                    // NEW INCIDENT: Create new NCQR
                    // Get next value from sequence for auto numbering
                    const { data: seqData, error: seqErr } = await supabase
                        .rpc('get_next_ncqr_sequence');
                    
                    let seqNum = 1;
                    if (!seqErr && seqData) {
                        seqNum = seqData;
                    } else {
                        // Fallback fallback if rpc fails
                        const { count } = await supabase
                            .from('ncqr_incidents')
                            .select('*', { count: 'exact', head: true });
                        seqNum = (count || 0) + 1;
                    }

                    const formattedSeq = String(seqNum).padStart(4, '0');
                    const plantName = p.sub_unit?.unit?.plant?.name || 'PLANT';
                    const unitName = p.sub_unit?.unit?.name || 'UNIT';
                    const subUnitName = p.sub_unit?.name || 'SUBUNIT';

                    // Clean names for safe numbering
                    const cleanName = (n: string) => n.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
                    const incidentNumber = `${formattedSeq}/ST/${cleanName(plantName)}/${cleanName(unitName)}/${cleanName(subUnitName)}`;

                    const { data: newInc, error: insertError } = await supabase
                        .from('ncqr_incidents')
                        .insert({
                            incident_number: incidentNumber,
                            plant_id: plantId,
                            unit_id: p.sub_unit?.unit?.id,
                            sub_unit_id: subUnitId,
                            ncqr_type: level,
                            first_outspec_time: oldestTime.toISOString(),
                            last_outspec_time: newestTime.toISOString(),
                            consecutive_hours: consecutiveHours,
                            status: 'in_progress'
                        })
                        .select()
                        .single();

                    if (insertError) throw insertError;

                    // Insert details
                    const detailsPayload = consecutiveOutspecs.map(o => ({
                        incident_id: newInc.id,
                        parameter_id: paramId,
                        parameter_name: `${p.parameter?.name}(${paramCode})`,
                        component_code: paramCode,
                        scheduled_time: o.scheduledTime,
                        actual_value: o.value,
                        target_min: minVal,
                        target_max: maxVal,
                        analysis_record_id: o.recordId
                    }));

                    await supabase
                        .from('ncqr_incident_details')
                        .insert(detailsPayload);

                    // Insert initial escalation log
                    await supabase
                        .from('ncqr_escalation_log')
                        .insert({
                            incident_id: newInc.id,
                            from_type: null,
                            to_type: level,
                            consecutive_hours: consecutiveHours
                        });

                    results.push({
                        subUnit: p.sub_unit?.name,
                        parameter: paramCode,
                        action: "created",
                        incidentId: newInc.id,
                        level: level,
                        consecutiveHours: consecutiveHours
                    });
                }
            }
        }

        return new Response(JSON.stringify({ success: true, processed: results }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200
        });

    } catch (error: any) {
        console.error('Error in ncqr-auto-detect:', error);
        return new Response(JSON.stringify({ error: error.message }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 500
        });
    }
});
