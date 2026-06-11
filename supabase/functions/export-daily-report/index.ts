// Edge Function: export-daily-report
// Deploy: supabase functions deploy export-daily-report
// Cron: 30 17 * * * (01:30 WITA / Asia/Makassar)
// Purpose: Export daily aggregated data to Google Sheets with two phases

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"
import { DateTime } from "https://esm.sh/luxon@3.2.1"
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_DRIVE_API = 'https://www.googleapis.com/drive/v3';
const GOOGLE_SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

interface DailyReportRequest {
    phase?: 'init' | 'data' | 'all';  // init=create sheets, data=fill data, all=both (default)
    forDate?: string;      // YYYY-MM-DD, default = yesterday
    plantIds?: string[];   // Filter specific plants, default = all
    includeToday?: boolean; // Include today's partial data
}

interface PlantData {
    id: string;
    name: string;
}

interface SampleData {
    id: string;
    name: string;
    sub_unit_id: string;
}

interface ParameterData {
    code: string;
    name: string;
    order_index: number;
}

// Helper: Get number of days in a month
function getDaysInMonth(year: number, month: number): number {
    return new Date(year, month + 1, 0).getDate();
}

// Helper: Get Indonesian month short name
function getMonthShort(month: number): string {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return months[month];
}

// Helper: Get Indonesian month full name
function getMonthFull(month: number): string {
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    return months[month];
}

// Helper: Convert column number to letter (1 = A, 2 = B, etc.)
function columnToLetter(col: number): string {
    let letter = '';
    while (col > 0) {
        const mod = (col - 1) % 26;
        letter = String.fromCharCode(65 + mod) + letter;
        col = Math.floor((col - 1) / 26);
    }
    return letter;
}

// Helper: Delay function for rate limiting
function delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Rate limit: 60 writes per minute = 1 write per second. Using 800ms for speed with margin.
const WRITE_DELAY_MS = 800;

// Helper: Safely call Google API with error handling and rate limiting
async function googleApiCall(url: string, options: RequestInit, description: string, isWrite: boolean = false): Promise<any> {
    if (isWrite) {
        await delay(WRITE_DELAY_MS);
    }

    const res = await fetch(url, options);
    const data = await res.json();

    if (!res.ok) {
        console.error(`Google API Error (${description}):`, JSON.stringify(data));
        throw new Error(`${description} failed: ${data.error?.message || res.statusText}`);
    }

    if (data.error) {
        console.error(`Google API Error in response (${description}):`, JSON.stringify(data.error));
        throw new Error(`${description} error: ${data.error.message}`);
    }

    return data;
}

// Helper: API Call with Retry and Exponential Backoff
async function googleApiCallWithRetry(url: string, options: RequestInit, description: string, isWrite: boolean = false, maxRetry = 5): Promise<any> {
    for (let attempt = 0; attempt <= maxRetry; attempt++) {
        try {
            return await googleApiCall(url, options, description, isWrite);
        } catch (e: any) {
            const msg = String(e?.message || e);
            const transient = msg.includes('429') ||
                msg.includes('Rate Limit') ||
                msg.includes('500') ||
                msg.includes('502') ||
                msg.includes('503') ||
                msg.includes('504');

            if (!transient || attempt === maxRetry) throw e;

            const backoff = 500 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
            console.log(`Retry ${attempt + 1}/${maxRetry} for "${description}" after ${backoff}ms`);
            await delay(backoff);
        }
    }
}

// Helper: Generate safe and unique sheet name
function generateSafeSheetName(sampleName: string, sampleId: string): string {
    const base = sampleName.replace(/[:\\\/*?\[\]]/g, '_').trim();
    const suffix = sampleId.replace(/-/g, '').slice(0, 8);
    const full = `${base}__${suffix}`;
    return full.length > 90 ? full.slice(0, 90) : full;
}

// Helper: Get value from JSON with aliases and case-insensitivity
function getValueRobust(values: any, code: string): number | null {
    if (!values) return null;

    // 1. Try exact match
    if (values[code] !== undefined && values[code] !== null) {
        const val = parseFloat(values[code]);
        return isNaN(val) ? null : val;
    }

    // 2. Try common aliases (Moisture/H2O/KA)
    const upperCode = code.toUpperCase();
    if (['H2O', 'KA', 'MOISTURE', 'KADARAIR'].includes(upperCode)) {
        const aliases = ['H2O', 'KA', 'Moisture', 'Kadar Air', 'h2o', 'ka', 'moisture'];
        for (const alias of aliases) {
            if (values[alias] !== undefined && values[alias] !== null) {
                const val = parseFloat(values[alias]);
                return isNaN(val) ? null : val;
            }
        }
    }

    // 3. Try case-insensitive scan
    const keys = Object.keys(values);
    const foundKey = keys.find(k => k.toLowerCase() === code.toLowerCase());
    if (foundKey && values[foundKey] !== undefined && values[foundKey] !== null) {
        const val = parseFloat(values[foundKey]);
        return isNaN(val) ? null : val;
    }

    return null;
}

serve(async (req) => {
    const corsHeaders = buildCorsHeaders(req);

    try {
        if (req.method === 'OPTIONS') {
            return new Response('ok', { headers: corsHeaders });
        }

        if (req.method !== 'POST') {
            return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
        }

        const access = await requirePrivilegedAccess(req, { roles: ['admin', 'manager'], allowCron: true });
        if (!access.ok) return access.response;

        const startTime = Date.now();
        let exportedCount = 0;
        let spreadsheetNames: string[] = [];
        let errors: string[] = [];

        try {
            const supabaseAdmin = createClient(
                Deno.env.get('SUPABASE_URL')!,
                Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
            );

            // Parse request body
            let requestBody: DailyReportRequest = {};
            try {
                requestBody = await req.json();
            } catch {
                // Empty body is fine, use defaults
            }

            // 1. Fetch settings from DB
            const { data: settings, error: settingsError } = await supabaseAdmin
                .from('app_settings')
                .select('key, value')
                .in('key', ['google_refresh_token', 'google_drive_folder_id', 'day_changeover_time', 'timezone']);

            if (settingsError) throw settingsError;

            const config = settings.reduce((acc, { key, value }) => ({ ...acc, [key]: value }), {} as any);
            const refreshToken = config.google_refresh_token;
            const folderId = config.google_drive_folder_id;
            const changeoverTime = config.day_changeover_time || '00:00';
            const timezone = config.timezone || 'Asia/Makassar';

            if (!refreshToken || !folderId) {
                return new Response(JSON.stringify({
                    success: false,
                    message: 'Google Sheets integration is not configured.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                });
            }

            // 2. Refresh Google Access Token
            const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    client_id: Deno.env.get('GOOGLE_CLIENT_ID'),
                    client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET'),
                    refresh_token: refreshToken,
                    grant_type: 'refresh_token',
                }),
            });

            const tokenData = await tokenResponse.json();
            if (!tokenData.access_token) {
                throw new Error('Failed to refresh Google access token: ' + JSON.stringify(tokenData));
            }
            const accessToken = tokenData.access_token;
            const authHeader = { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

            // 3. Determine dates to process
            const now = new Date();
            const datesToProcess: Date[] = [];
            const MAX_BACKFILL_DAYS = 5;

            if (requestBody.forDate) {
                datesToProcess.push(new Date(requestBody.forDate));
            } else if (requestBody.includeToday) {
                const todayStr = new Intl.DateTimeFormat('en-CA', {
                    timeZone: timezone,
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit'
                }).format(now);
                datesToProcess.push(new Date(todayStr));
            } else {
                // Auto / Cron mode - process yesterday
                const todayStr = new Intl.DateTimeFormat('en-CA', {
                    timeZone: timezone,
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit'
                }).format(now);

                const todayDate = new Date(todayStr);
                const yesterdayDate = new Date(todayDate);
                yesterdayDate.setDate(yesterdayDate.getDate() - 1);

                // Self-healing: Check last successful export
                const { data: lastLog } = await supabaseAdmin
                    .from('export_logs')
                    .select('target_date')
                    .eq('status', 'success')
                    .not('target_date', 'is', null)
                    .order('target_date', { ascending: false })
                    .limit(1)
                    .maybeSingle();

                if (!lastLog?.target_date) {
                    console.log('No history found, defaulting to yesterday.');
                    datesToProcess.push(yesterdayDate);
                } else {
                    const lastSuccessDate = new Date(lastLog.target_date);
                    const nextDate = new Date(lastSuccessDate);
                    nextDate.setDate(nextDate.getDate() + 1);

                    let addedCount = 0;
                    while (nextDate <= yesterdayDate && addedCount < MAX_BACKFILL_DAYS) {
                        datesToProcess.push(new Date(nextDate));
                        nextDate.setDate(nextDate.getDate() + 1);
                        addedCount++;
                    }

                    if (datesToProcess.length > 0) {
                        console.log(`Self-healing: Found gap. Processing ${datesToProcess.length} days.`);
                    }
                }
            }

            if (datesToProcess.length === 0) {
                return new Response(JSON.stringify({
                    success: true,
                    message: 'Already up to date.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                });
            }

            console.log(`Plan: Exporting dates: ${datesToProcess.map(d => d.toISOString().split('T')[0]).join(', ')}`);

            // 4. Fetch all plants
            let plantsQuery = supabaseAdmin.from('plants').select('id, name');
            if (requestBody.plantIds && requestBody.plantIds.length > 0) {
                plantsQuery = plantsQuery.in('id', requestBody.plantIds);
            }
            const { data: plants, error: plantsError } = await plantsQuery;
            if (plantsError) throw plantsError;

            if (!plants || plants.length === 0) {
                return new Response(JSON.stringify({
                    success: true,
                    message: 'No plants found to export.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                });
            }

            console.log(`Processing ${plants.length} plants`);

            // 5. Fetch units, sub_units, samples, parameters in parallel
            const [
                { data: units },
                { data: subUnits },
                { data: samples },
                { data: parameters }
            ] = await Promise.all([
                supabaseAdmin.from('units').select('id, plant_id, name'),
                supabaseAdmin.from('sub_units').select('id, unit_id, name'),
                supabaseAdmin.from('sample_definitions').select('id, sub_unit_id, name, is_active'),
                supabaseAdmin.from('parameters').select('id, sample_definition_id, code, name, order_index').order('order_index')
            ]);

            // Build lookup maps
            const unitsByPlant = new Map<string, any[]>();
            units?.forEach(u => {
                const list = unitsByPlant.get(u.plant_id) || [];
                list.push(u);
                unitsByPlant.set(u.plant_id, list);
            });

            const subUnitsByUnit = new Map<string, any[]>();
            subUnits?.forEach(su => {
                const list = subUnitsByUnit.get(su.unit_id) || [];
                list.push(su);
                subUnitsByUnit.set(su.unit_id, list);
            });

            const samplesBySubUnit = new Map<string, SampleData[]>();
            samples?.forEach(s => {
                if (s.is_active !== false) {
                    const list = samplesBySubUnit.get(s.sub_unit_id) || [];
                    list.push(s);
                    samplesBySubUnit.set(s.sub_unit_id, list);
                }
            });

            const paramsBySample = new Map<string, ParameterData[]>();
            parameters?.forEach(p => {
                const list = paramsBySample.get(p.sample_definition_id) || [];
                list.push(p);
                paramsBySample.set(p.sample_definition_id, list);
            });

            // 6. Process dates
            for (const targetDate of datesToProcess) {
                const targetDateStr = targetDate.toISOString().split('T')[0];
                const [yStr, mStr, dStr] = targetDateStr.split('-');
                const targetYear = parseInt(yStr);
                const targetMonth = parseInt(mStr) - 1;
                const targetDay = parseInt(dStr);
                const monthFull = getMonthFull(targetMonth);
                const monthShort = getMonthShort(targetMonth);
                const daysInMonth = getDaysInMonth(targetYear, targetMonth);

                let dailyExportedCount = 0;
                let dailyErrors: string[] = [];

                console.log(`\n=== Processing Date: ${targetDateStr} ===`);

                const phase = requestBody.phase || 'all';
                console.log(`Running phase: ${phase}`);

                // Process each plant
                for (const plant of plants as PlantData[]) {
                    try {
                        console.log(`\n=== Processing plant: ${plant.name} ===`);

                        // Distributed Lock Check
                        const { error: lockError } = await supabaseAdmin
                            .from('export_run_locks')
                            .insert({
                                plant_id: plant.id,
                                target_date: targetDateStr,
                                phase: phase
                            });

                        if (lockError) {
                            console.log(`Lock exists for Plant ${plant.name} Date ${targetDateStr} Phase ${phase}. Skipping.`);
                            errors.push(`Skipped ${plant.name} (locked)`);
                            continue;
                        }

                        // Get samples for this plant
                        const plantUnits = unitsByPlant.get(plant.id) || [];
                        const plantSamples: SampleData[] = [];

                        for (const unit of plantUnits) {
                            const unitSubUnits = subUnitsByUnit.get(unit.id) || [];
                            for (const su of unitSubUnits) {
                                const samps = samplesBySubUnit.get(su.id) || [];
                                plantSamples.push(...samps);
                            }
                        }

                        if (plantSamples.length === 0) {
                            console.log(`No samples for plant ${plant.name}, skipping`);
                            continue;
                        }

                        console.log(`Found ${plantSamples.length} samples`);

                        // File format: <MMM-YYYY>_<PlantName>
                        const spreadsheetName = `${monthShort}-${targetYear}_${plant.name.replace(/\s+/g, '')}`;

                        const searchUrl = `${GOOGLE_DRIVE_API}/files?q='${folderId}' in parents and name='${spreadsheetName}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false&fields=files(id)`;
                        const searchData = await googleApiCallWithRetry(searchUrl, { headers: authHeader }, `Search spreadsheet ${spreadsheetName}`);

                        let spreadsheetId = searchData.files?.[0]?.id;

                        if (!spreadsheetId) {
                            console.log(`Creating new spreadsheet: ${spreadsheetName}`);
                            const createData = await googleApiCallWithRetry(
                                `${GOOGLE_SHEETS_API}`,
                                {
                                    method: 'POST',
                                    headers: authHeader,
                                    body: JSON.stringify({ properties: { title: spreadsheetName } }),
                                },
                                `Create spreadsheet ${spreadsheetName}`,
                                true
                            );
                            spreadsheetId = createData.spreadsheetId;

                            // Move to target folder
                            await fetch(`${GOOGLE_DRIVE_API}/files/${spreadsheetId}?addParents=${folderId}`, {
                                method: 'PATCH',
                                headers: authHeader,
                            });
                            console.log(`Created and moved spreadsheet: ${spreadsheetId}`);
                        } else {
                            console.log(`Found existing spreadsheet: ${spreadsheetId}`);
                        }

                        spreadsheetNames.push(spreadsheetName);

                        // Get existing sheets info
                        const sheetInfoData = await googleApiCallWithRetry(
                            `${GOOGLE_SHEETS_API}/${spreadsheetId}?fields=sheets(properties(sheetId,title))`,
                            { headers: authHeader },
                            `Get sheets info for ${spreadsheetName}`
                        );

                        const existingSheets = new Map<string, number>(
                            sheetInfoData.sheets?.map((s: any) => [s.properties.title, s.properties.sheetId]) || []
                        );
                        console.log(`Existing sheets: ${Array.from(existingSheets.keys()).join(', ')}`);

                        // PHASE 1 (init): Create sheets for all samples
                        if (phase === 'init' || phase === 'all') {
                            for (const sample of plantSamples) {
                                try {
                                    const sampleParams = paramsBySample.get(sample.id) || [];
                                    if (sampleParams.length === 0) {
                                        console.log(`No parameters for sample ${sample.name}, skipping sheet creation`);
                                        continue;
                                    }

                                    const sheetName = generateSafeSheetName(sample.name, sample.id);

                                    if (existingSheets.has(sheetName)) {
                                        continue; // Sheet already exists
                                    }

                                    console.log(`Creating sheet: ${sheetName}`);

                                    const addSheetData = await googleApiCallWithRetry(
                                        `${GOOGLE_SHEETS_API}/${spreadsheetId}:batchUpdate`,
                                        {
                                            method: 'POST',
                                            headers: authHeader,
                                            body: JSON.stringify({
                                                requests: [{ addSheet: { properties: { title: sheetName } } }]
                                            }),
                                        },
                                        `Create sheet ${sheetName}`,
                                        true
                                    );

                                    const sheetId = addSheetData.replies?.[0]?.addSheet?.properties?.sheetId;
                                    existingSheets.set(sheetName, sheetId!);
                                    console.log(`Created sheet with ID: ${sheetId}`);

                                    // Build initial sheet structure
                                    // Row 1: Title
                                    const titleRow = [`${sample.name} - ${monthFull} ${targetYear}`];
                                    // Row 2: Header with Tgl and parameters (no sub-header)
                                    const headerRow = ['Tgl', ...sampleParams.map(p => p.code)];

                                    // Rows 3-33 (or less): Date rows with empty data
                                    const dateRows: any[][] = [];
                                    for (let d = 1; d <= daysInMonth; d++) {
                                        const row: (string | number)[] = [d];
                                        sampleParams.forEach(() => row.push(''));
                                        dateRows.push(row);
                                    }

                                    // Empty separator row + stats footer
                                    const emptyRow: any[] = [];
                                    const statsRows = buildEmptyStatsRows(sampleParams);

                                    const allValues = [
                                        titleRow,
                                        headerRow,
                                        ...dateRows,
                                        emptyRow,
                                        ...statsRows
                                    ];

                                    await googleApiCallWithRetry(
                                        `${GOOGLE_SHEETS_API}/${spreadsheetId}/values/'${sheetName}'!A1?valueInputOption=USER_ENTERED`,
                                        {
                                            method: 'PUT',
                                            headers: authHeader,
                                            body: JSON.stringify({ values: allValues }),
                                        },
                                        `Write initial structure to ${sheetName}`,
                                        true
                                    );
                                    console.log(`Wrote initial structure for ${sheetName}`);

                                } catch (sheetError: any) {
                                    console.error(`Error creating sheet for ${sample.name}:`, sheetError);
                                    errors.push(`Sheet creation ${sample.name}: ${sheetError.message}`);
                                    dailyErrors.push(`Sheet creation ${sample.name}: ${sheetError.message}`);
                                }
                            }

                            console.log(`Phase 1 complete: ${existingSheets.size} sheets ready`);
                        }

                        // PHASE 2 (data): Update data for samples
                        if (phase === 'data' || phase === 'all') {
                            for (const sample of plantSamples) {
                                try {
                                    const sampleParams = paramsBySample.get(sample.id) || [];
                                    if (sampleParams.length === 0) {
                                        continue;
                                    }

                                    const sheetName = generateSafeSheetName(sample.name, sample.id);

                                    if (!existingSheets.has(sheetName)) {
                                        console.log(`Sheet ${sheetName} not found, skipping data update`);
                                        continue;
                                    }

                                    // Calculate start and end times
                                    const [coHour, coMinute] = changeoverTime.split(':').map(Number);
                                    const procDate = DateTime.fromISO(targetDateStr, { zone: timezone });

                                    const startTime = procDate.set({
                                        hour: coHour,
                                        minute: coMinute || 0,
                                        second: 0,
                                        millisecond: 0
                                    });
                                    const endTime = startTime.plus({ days: 1 });

                                    console.log(`Querying ${sample.name} from ${startTime.toISO()} to ${endTime.toISO()} (${timezone})`);

                                    // Query aggregated data using RPC
                                    const { data: dailyData, error: dailyError } = await supabaseAdmin.rpc('get_daily_report_for_export', {
                                        p_sample_id: sample.id,
                                        p_start_time: startTime.toISO(),
                                        p_end_time: endTime.toISO()
                                    });

                                    if (dailyError) {
                                        console.error(`Error fetching data for sample ${sample.name}:`, dailyError);
                                        errors.push(`${sample.name}: ${dailyError.message}`);
                                        continue;
                                    }

                                    if (!dailyData || dailyData.length === 0) {
                                        console.log(`No data for sample ${sample.name} on ${targetDateStr}`);
                                        continue;
                                    }

                                    const avgRow = dailyData[0];
                                    console.log(`Found data for ${sample.name}, record_count: ${avgRow.record_count}`);

                                    // Build data row with average values
                                    const dataValues: (string | number)[] = [];
                                    sampleParams.forEach(p => {
                                        const val = getValueRobust(avgRow?.avg_values, p.code);
                                        dataValues.push(val !== null ? parseFloat(val.toFixed(2)) : '');
                                    });

                                    // Row for target date: Row 2 + targetDay (header is row 2, so day 1 = row 3)
                                    const dateRowNumber = 2 + targetDay;
                                    const dataRange = `'${sheetName}'!B${dateRowNumber}:${columnToLetter(sampleParams.length + 1)}${dateRowNumber}`;

                                    await googleApiCallWithRetry(
                                        `${GOOGLE_SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(dataRange)}?valueInputOption=USER_ENTERED`,
                                        {
                                            method: 'PUT',
                                            headers: authHeader,
                                            body: JSON.stringify({ values: [dataValues] }),
                                        },
                                        `Update data for ${sheetName} row ${dateRowNumber}`,
                                        true
                                    );
                                    console.log(`Updated data row ${dateRowNumber}`);

                                    // Recalculate and update stats
                                    const dataStartRow = 3;
                                    const dataEndRow = 2 + daysInMonth;
                                    const allDataRange = `'${sheetName}'!B${dataStartRow}:${columnToLetter(sampleParams.length + 1)}${dataEndRow}`;

                                    const allDataJson = await googleApiCallWithRetry(
                                        `${GOOGLE_SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(allDataRange)}`,
                                        { headers: authHeader },
                                        `Fetch data for stats ${sheetName}`
                                    );
                                    const allDataRows = allDataJson.values || [];

                                    const parsedData = parseDataRowsForStats(allDataRows, sampleParams);
                                    const statsRows = buildStatsRowsFromData(sampleParams, parsedData);

                                    const statsStartRow = dataEndRow + 2;
                                    const statsRange = `'${sheetName}'!A${statsStartRow}`;

                                    await googleApiCallWithRetry(
                                        `${GOOGLE_SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(statsRange)}?valueInputOption=USER_ENTERED`,
                                        {
                                            method: 'PUT',
                                            headers: authHeader,
                                            body: JSON.stringify({ values: statsRows }),
                                        },
                                        `Update stats for ${sheetName}`,
                                        true
                                    );
                                    console.log(`Updated stats at row ${statsStartRow}`);

                                    exportedCount++;
                                    dailyExportedCount++;

                                } catch (sampleError: any) {
                                    console.error(`Error processing sample ${sample.name}:`, sampleError);
                                    errors.push(`${sample.name}: ${sampleError.message}`);
                                    dailyErrors.push(`${sample.name}: ${sampleError.message}`);
                                }
                            }

                            console.log(`Phase 2 complete for plant: ${plant.name}`);
                        }

                        console.log(`Completed plant: ${plant.name}`);

                    } catch (plantError: any) {
                        console.error(`Error processing plant ${plant.name}:`, plantError);
                        errors.push(`Plant ${plant.name}: ${plantError.message}`);
                        dailyErrors.push(`Plant ${plant.name}: ${plantError.message}`);
                    }
                }

                // Log export result
                await supabaseAdmin.from('export_logs').insert({
                    target_date: targetDateStr,
                    status: dailyErrors.length > 0 ? 'partial' : 'success',
                    records_exported: dailyExportedCount,
                    spreadsheet_name: spreadsheetNames.join(', '),
                    message: dailyErrors.length > 0
                        ? `Exported ${dailyExportedCount} samples with ${dailyErrors.length} errors.`
                        : `Exported ${dailyExportedCount} samples for ${targetDateStr}`,
                    duration_ms: Date.now() - startTime
                });
            }

            // Final Response
            const totalDuration = Date.now() - startTime;
            const phaseRan = requestBody.phase || 'all';
            return new Response(JSON.stringify({
                success: true,
                phase: phaseRan,
                message: phaseRan === 'init'
                    ? `Phase "init": Created/verified sheets for ${datesToProcess.length} dates.`
                    : phaseRan === 'data'
                        ? `Phase "data": Updated ${exportedCount} samples for ${datesToProcess.length} dates.`
                        : `Phase "all": Processed ${datesToProcess.length} dates. Total exported: ${exportedCount}.`,
                spreadsheets: spreadsheetNames,
                datesProcessed: datesToProcess.map(d => d.toISOString().split('T')[0]),
                duration: totalDuration,
                errors: errors.length > 0 ? errors : undefined
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });

        } catch (error: any) {
            console.error('Export error:', error);

            try {
                const supabaseAdmin = createClient(
                    Deno.env.get('SUPABASE_URL')!,
                    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
                );
                await supabaseAdmin.from('export_logs').insert({
                    status: 'error',
                    records_exported: exportedCount,
                    spreadsheet_name: spreadsheetNames.join(', '),
                    message: error.message || 'Unknown error',
                    duration_ms: Date.now() - startTime
                });
            } catch (logError) {
                console.error('Failed to log error:', logError);
            }

            return new Response(JSON.stringify({
                success: false,
                error: error.message,
                exportedCount,
                spreadsheets: spreadsheetNames
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 500,
            });
        }
    } catch (globalError: any) {
        console.error('Global error:', globalError);
        return new Response(JSON.stringify({
            success: false,
            error: globalError.message || 'Unexpected error occurred'
        }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 500,
        });
    }
});

// Helper: Build empty stats rows for initial sheet creation
function buildEmptyStatsRows(params: ParameterData[]): any[][] {
    const avgRow: (string | number)[] = ['average'];
    const minRow: (string | number)[] = ['min'];
    const maxRow: (string | number)[] = ['max'];
    const sdRow: (string | number)[] = ['stad dev.'];

    params.forEach(() => {
        avgRow.push('');
        minRow.push('');
        maxRow.push('');
        sdRow.push('');
    });

    return [avgRow, minRow, maxRow, sdRow];
}

// Helper: Parse data rows from sheet for stats calculation
function parseDataRowsForStats(rows: any[][], params: ParameterData[]): Map<string, number[]> {
    const result = new Map<string, number[]>();
    params.forEach(p => result.set(p.code, []));

    rows.forEach(row => {
        if (!row || row.length === 0) return;
        params.forEach((p, idx) => {
            const val = parseFloat(row[idx]);
            if (!isNaN(val)) {
                result.get(p.code)!.push(val);
            }
        });
    });

    return result;
}

// Helper: Build stats rows from parsed sheet data
function buildStatsRowsFromData(params: ParameterData[], data: Map<string, number[]>): any[][] {
    const avgRow: (string | number)[] = ['average'];
    const minRow: (string | number)[] = ['min'];
    const maxRow: (string | number)[] = ['max'];
    const sdRow: (string | number)[] = ['stad dev.'];

    params.forEach(p => {
        const values = data.get(p.code) || [];
        if (values.length === 0) {
            avgRow.push('');
            minRow.push('');
            maxRow.push('');
            sdRow.push('');
            return;
        }

        const count = values.length;
        const sum = values.reduce((a, b) => a + b, 0);
        const avg = sum / count;
        const min = Math.min(...values);
        const max = Math.max(...values);
        const variance = values.reduce((acc, val) => acc + Math.pow(val - avg, 2), 0) / count;
        const sd = Math.sqrt(variance);

        avgRow.push(parseFloat(avg.toFixed(2)));
        minRow.push(parseFloat(min.toFixed(2)));
        maxRow.push(parseFloat(max.toFixed(2)));
        sdRow.push(parseFloat(sd.toFixed(2)));
    });

    return [avgRow, minRow, maxRow, sdRow];
}
