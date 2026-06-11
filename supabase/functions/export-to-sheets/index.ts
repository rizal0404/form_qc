// Deploy with: supabase functions deploy export-to-sheets
// Set Secrets:
// supabase secrets set GOOGLE_CLIENT_ID=...
// supabase secrets set GOOGLE_CLIENT_SECRET=...
// supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_DRIVE_API = 'https://www.googleapis.com/drive/v3';
const GOOGLE_SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
  }

  const access = await requirePrivilegedAccess(req, { roles: ['admin', 'manager'], allowCron: true });
  if (!access.ok) return access.response;

  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // 1. Fetch settings from DB
    const { data: settings, error: settingsError } = await supabaseAdmin
      .from('app_settings')
      .select('key, value')
      .in('key', ['google_refresh_token', 'google_drive_folder_id']);

    if (settingsError) throw settingsError;

    const config = settings.reduce((acc, { key, value }) => ({ ...acc, [key]: value }), {} as any);
    const refreshToken = config.google_refresh_token;
    const folderId = config.google_drive_folder_id;

    if (!refreshToken || !folderId) {
      return new Response(JSON.stringify({ message: 'Google Sheets integration is not configured.' }), {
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
      throw new Error('Failed to refresh Google access token.');
    }
    const accessToken = tokenData.access_token;
    const authHeader = { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

    // 3. Determine filename and find/create spreadsheet (using Asia/Makassar timezone)
    const now = new Date();
    const timezone = 'Asia/Makassar';
    const fileName = now.toLocaleString('id-ID', { month: 'long', timeZone: timezone }) + '-' + now.toLocaleString('en-CA', { year: 'numeric', timeZone: timezone });

    const searchUrl = `${GOOGLE_DRIVE_API}/files?q='${folderId}' in parents and name='${fileName}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false&fields=files(id)`;
    const searchRes = await fetch(searchUrl, { headers: authHeader });
    const searchData = await searchRes.json();

    let spreadsheetId = searchData.files?.[0]?.id;
    let isNewSheet = false;

    if (!spreadsheetId) {
      isNewSheet = true;
      const createRes = await fetch(`${GOOGLE_SHEETS_API}`, {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({ properties: { title: fileName } }),
      });
      const createData = await createRes.json();
      spreadsheetId = createData.spreadsheetId;

      // Move the created file to the target folder
      await fetch(`${GOOGLE_DRIVE_API}/files/${spreadsheetId}?addParents=${folderId}`, {
        method: 'PATCH',
        headers: authHeader,
      });
    }

    // 4. Fetch data from Supabase
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    const [{ data: records }, { data: samples }, { data: parameters }] = await Promise.all([
      supabaseAdmin.from('analysis_records').select('*').gte('created_at', yesterday.toISOString()),
      supabaseAdmin.from('sample_definitions').select(`
        id, 
        name,
        sub_unit:sub_units!inner(
          id,
          name,
          unit:units!inner(
            id,
            name,
            plant:plants!inner(
              id,
              name
            )
          )
        )
      `),
      supabaseAdmin.from('parameters').select('code, name, unit')
    ]);

    if (!records || records.length === 0) {
      return new Response(JSON.stringify({ message: 'No new records to export.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 5. Prepare data for sheets
    const allParamCodes = [...new Set(parameters.map(p => p.code))].sort();

    // Build sample info map with plant, unit, sub-unit hierarchy
    const sampleInfoMap = new Map(samples.map(s => [s.id, {
      name: s.name,
      subUnitName: s.sub_unit?.name || '',
      unitName: s.sub_unit?.unit?.name || '',
      plantName: s.sub_unit?.unit?.plant?.name || ''
    }]));

    const headers = ['Timestamp', 'Plant', 'Unit', 'Sub-Unit', 'Sample', 'Operator', 'Shift', ...allParamCodes];

    const rows = records.map(record => {
      const sampleInfo: { name: string; subUnitName: string; unitName: string; plantName: string } =
        sampleInfoMap.get(record.sample_definition_id) as any || {
          name: record.sample_definition_id,
          subUnitName: '',
          unitName: '',
          plantName: ''
        };

      const rowData: (string | number)[] = [
        new Date(record.scheduled_time).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' }),
        sampleInfo.plantName,
        sampleInfo.unitName,
        sampleInfo.subUnitName,
        sampleInfo.name,
        record.operator || '',
        record.shift || '',
      ];
      allParamCodes.forEach(code => {
        // FIX: Cast `code` to string, as it is inferred as `unknown` from the untyped Supabase query.
        rowData.push(record.values?.[code as string] ?? '');
      });
      return rowData;
    });

    // 6. Append data to sheet
    const appendUrl = `${GOOGLE_SHEETS_API}/${spreadsheetId}/values/Sheet1!A1:append?valueInputOption=USER_ENTERED`;
    const appendBody = {
      values: isNewSheet ? [headers, ...rows] : rows,
    };

    const appendRes = await fetch(appendUrl, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify(appendBody),
    });

    if (!appendRes.ok) {
      throw new Error(`Google Sheets API Error: ${await appendRes.text()}`);
    }

    return new Response(JSON.stringify({ success: true, message: `Appended ${rows.length} rows to ${fileName}.` }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});
