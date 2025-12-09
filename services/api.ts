

import { supabase } from './supabaseClient';
import { archiveClient } from './archiveClient';
import { 
  Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, 
  AnalysisRecord, ParameterTemplate, Shift, Operator, AppSetting, ArchivingLog,
  SampleCategoryDefinition, ProductType, GoogleSettings
} from '../types';

/**
 * SERVICE LAYER (Repository Pattern)
 * 
 * Updated to support Tiered Storage (Hot vs Cold Data).
 */

// Configuration: Data older than this stays in Supabase, older moves to Archive
// Note: This is now a fallback, actual value comes from app_settings DB
const DEFAULT_RETENTION_DAYS = 30;

// --- AUTH SERVICE ---
export const authService = {
  getSession: () => supabase.auth.getSession(),
  onAuthStateChange: (callback: (event: any, session: any) => void) => 
    supabase.auth.onAuthStateChange(callback),
  signIn: (email: string, password: string) => 
    supabase.auth.signInWithPassword({ email, password }),
  signUp: (email: string, password: string) => 
    supabase.auth.signUp({ email, password }),
  signOut: () => supabase.auth.signOut(),
  signInWithGoogle: () => supabase.auth.signInWithOAuth({ provider: 'google' }),
};

// --- PLANT SERVICE ---
export const plantService = {
  getAll: async () => {
    const { data, error } = await supabase.from('plants').select('*').order('name');
    if (error) throw error;
    return data as Plant[];
  },
  create: async (name: string) => {
    const { data, error } = await supabase.from('plants').insert({ name }).select().single();
    if (error) throw error;
    return data as Plant;
  },
  update: async (id: string, updates: Partial<Plant>) => {
    const { error } = await supabase.from('plants').update(updates).eq('id', id);
    if (error) throw error;
  },
  delete: async (id: string) => {
    const { error } = await supabase.from('plants').delete().eq('id', id);
    if (error) throw error;
  }
};

// --- UNIT SERVICE ---
export const unitService = {
  getAll: async () => {
    const { data, error } = await supabase.from('units').select('*').order('name');
    if (error) throw error;
    return data as ProductionUnit[];
  },
  create: async (plantId: string, name: string) => {
    const { data, error } = await supabase.from('units').insert({ plant_id: plantId, name }).select().single();
    if (error) throw error;
    return data as ProductionUnit;
  },
  update: async (id: string, updates: Partial<ProductionUnit>) => {
    const { error } = await supabase.from('units').update(updates).eq('id', id);
    if (error) throw error;
  },
  delete: async (id: string) => {
    const { error } = await supabase.from('units').delete().eq('id', id);
    if (error) throw error;
  }
};

// --- SUB-UNIT SERVICE (NEW) ---
export const subUnitService = {
  getAll: async () => {
    const { data, error } = await supabase.from('sub_units').select('*').order('name');
    if (error) throw error;
    return data as SubUnit[];
  },
  create: async (unitId: string, name: string) => {
    const { data, error } = await supabase.from('sub_units').insert({ unit_id: unitId, name }).select().single();
    if (error) throw error;
    return data as SubUnit;
  },
  update: async (id: string, updates: Partial<SubUnit>) => {
    const { error } = await supabase.from('sub_units').update(updates).eq('id', id);
    if (error) throw error;
  },
  delete: async (id: string) => {
    const { error } = await supabase.from('sub_units').delete().eq('id', id);
    if (error) throw error;
  }
};


// --- SAMPLE DEFINITION SERVICE ---
export const sampleService = {
  getAll: async () => {
    const { data, error } = await supabase.from('sample_definitions').select('*').order('name');
    if (error) throw error;
    return data as SampleDefinition[];
  },
  create: async (sample: Partial<SampleDefinition>) => {
    const { data, error } = await supabase.from('sample_definitions').insert(sample).select().single();
    if (error) throw error;
    return data as SampleDefinition;
  },
  update: async (id: string, updates: Partial<SampleDefinition>) => {
    const { error } = await supabase.from('sample_definitions').update(updates).eq('id', id);
    if (error) throw error;
  },
  delete: async (id: string) => {
    const { error } = await supabase.from('sample_definitions').delete().eq('id', id);
    if (error) throw error;
  }
};

// --- PARAMETER SERVICE ---
export const parameterService = {
  getAll: async () => {
    const { data, error } = await supabase.from('parameters').select('*').order('order_index');
    if (error) throw error;
    return data as AnalysisParameter[];
  },
  getBySampleId: async (sampleId: string) => {
    const { data, error } = await supabase.from('parameters').select('*').eq('sample_definition_id', sampleId).order('order_index');
    if (error) throw error;
    return data as AnalysisParameter[];
  },
  create: async (param: Partial<AnalysisParameter>) => {
    const { data, error } = await supabase.from('parameters').insert(param).select().single();
    if (error) throw error;
    return data as AnalysisParameter;
  },
  createBulk: async (params: Partial<AnalysisParameter>[]) => {
    const { data, error } = await supabase.from('parameters').insert(params).select();
    if (error) throw error;
    return data as AnalysisParameter[];
  },
  update: async (id: string, updates: Partial<AnalysisParameter>) => {
    const { error } = await supabase.from('parameters').update(updates).eq('id', id);
    if (error) throw error;
  },
  upsertBulk: async (params: Partial<AnalysisParameter>[]) => {
    const { error } = await supabase.from('parameters').upsert(params);
    if (error) throw error;
  },
  delete: async (id: string) => {
    const { error } = await supabase.from('parameters').delete().eq('id', id);
    if (error) throw error;
  },
  deleteBulk: async (ids: string[]) => {
    if (ids.length === 0) return;
    const { error } = await supabase.from('parameters').delete().in('id', ids);
    if (error) throw error;
  },
};

// --- TEMPLATE LIBRARY SERVICE ---
export const templateService = {
  getAll: async () => {
    const { data, error } = await supabase.from('parameter_templates').select('*').order('name');
    if (error) throw error;
    return data as ParameterTemplate[];
  },
  create: async (template: Partial<ParameterTemplate>) => {
    const { error } = await supabase.from('parameter_templates').insert(template);
    if (error) throw error;
  },
  update: async (id: string, updates: Partial<ParameterTemplate>) => {
    const { error } = await supabase.from('parameter_templates').update(updates).eq('id', id);
    if (error) throw error;
  },
  delete: async (id: string) => {
    const { error } = await supabase.from('parameter_templates').delete().eq('id', id);
    if (error) throw error;
  },
  deleteBatch: async (ids: string[]) => {
      const { error } = await supabase.from('parameter_templates').delete().in('id', ids);
      if (error) throw error;
  }
};

// --- SYSTEM SERVICE (SETTINGS & ARCHIVING) ---
export const systemService = {
    getRetentionDays: async () => {
        const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'retention_days').maybeSingle();
        if (error) return DEFAULT_RETENTION_DAYS;
        return data ? parseInt(data.value) : DEFAULT_RETENTION_DAYS;
    },
    updateRetentionDays: async (days: number) => {
        const { error } = await supabase.from('app_settings').upsert({ 
            key: 'retention_days', 
            value: days.toString(),
            description: 'Days to keep data in Hot Storage before archiving'
        });
        if (error) throw error;
    },
    getArchivingLogs: async () => {
        const { data, error } = await supabase.from('archiving_logs').select('*').order('executed_at', { ascending: false }).limit(20);
        if (error) throw error;
        return data as ArchivingLog[];
    },
    runManualArchiver: async () => {
        const { data, error } = await supabase.functions.invoke('archiver', {
            body: { manual: true }
        });
        if (error) throw error;
        return data;
    },

    // NEW: Google Sheets Integration
    getGoogleSettings: async (): Promise<GoogleSettings> => {
        const { data, error } = await supabase.from('app_settings').select('key, value').in('key', ['google_drive_folder_id', 'google_refresh_token', 'google_auth_email']);
        if (error) throw error;
        
        const settings = data.reduce((acc, { key, value }) => ({ ...acc, [key]: value }), {} as any);

        return {
          folderId: settings['google_drive_folder_id'] || '',
          email: settings['google_auth_email'] || '',
          connected: !!settings['google_refresh_token'],
        };
    },
    updateGoogleFolderId: async (folderId: string) => {
        const { error } = await supabase.from('app_settings').upsert({ 
          key: 'google_drive_folder_id', 
          value: folderId,
          description: 'The ID of the Google Drive folder for monthly reports.'
        });
        if (error) throw error;
    },
    saveGoogleToken: async (refreshToken: string) => {
        try {
            // FIX 1: Add retry logic for session retrieval (with timeout protection)
            let sessionData;
            let retries = 0;
            while (!sessionData?.session && retries < 3) {
                const result = await supabase.auth.getSession();
                sessionData = result.data;
                if (!sessionData?.session) {
                    await new Promise(r => setTimeout(r, 500)); // Wait 500ms before retry
                    retries++;
                }
            }
            
            if (!sessionData?.session) {
                throw new Error('Session not found. Please try signing in again.');
            }

            const accessToken = sessionData.session.access_token;
            const email = sessionData.session.user?.email;
            
            if (!accessToken) {
                throw new Error('Access token not found. Please refresh the page and try again.');
            }
            
            if (!email) {
                throw new Error('User email not found in session.');
            }

            // FIX 1: Validate refresh token format (basic check)
            if (!refreshToken || refreshToken.length < 50) {
                throw new Error('Invalid refresh token received from Google. Please try reconnecting.');
            }

            const { data, error } = await supabase.functions.invoke('set-google-token', {
                body: { refreshToken, accessToken, email }
            });
            
            if (error) {
                // More specific error messages
                const message = (data as any)?.error || error.message || 'Unknown error';
                if (message.includes('User not found')) {
                    throw new Error('Your session has expired. Please sign in again.');
                }
                throw new Error(message);
            }
        } catch (error: any) {
            console.error('Token save error:', error);
            throw new Error(error.message || 'Failed to save Google connection.');
        }
    },
    disconnectGoogleAccount: async () => {
        const { error } = await supabase.from('app_settings').delete().in('key', ['google_refresh_token', 'google_auth_email']);
        if (error) throw error;
    },
};

// --- ANALYSIS RECORD SERVICE (HYBRID HOT/COLD) ---
export const recordService = {
  /**
   * Get Recent records (Dashboard).
   * Dashboard usually looks at last 24h, so this is always "Hot" data.
   */
  getRecent: async (sampleIds: string[], days: number = 1) => {
    const startDate = new Date();
    startDate.setHours(startDate.getHours() - (days * 24));

    const { data, error } = await supabase
      .from('analysis_records')
      .select('*')
      .in('sample_definition_id', sampleIds)
      .gte('scheduled_time', startDate.toISOString())
      .order('scheduled_time', { ascending: false });
    
    if (error) throw error;
    return data as AnalysisRecord[];
  },
  
  /**
   * Get Records by Date Range (Reports).
   * This implements the HYBRID logic.
   */
  getByDateRange: async (sampleDefinitionId: string, startDate: Date) => {
      // Fetch dynamic retention setting (or fallback)
      let retentionDays = DEFAULT_RETENTION_DAYS;
      try {
        const { data } = await supabase.from('app_settings').select('value').eq('key', 'retention_days').maybeSingle();
        if (data) retentionDays = parseInt(data.value);
      } catch (e) {
        console.warn('Using default retention');
      }

      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - retentionDays);
      const endDate = new Date(); // Now

      let hotRecords: AnalysisRecord[] = [];
      let coldRecords: AnalysisRecord[] = [];

      // 1. Determine which DBs to query
      const needsCold = startDate < cutoffDate;
      const needsHot = endDate >= cutoffDate; // Usually always true unless querying only past

      try {
          // 2. Parallel Fetching
          const promises = [];

          if (needsHot) {
              const hotStart = startDate > cutoffDate ? startDate : cutoffDate;
              promises.push(
                  supabase
                    .from('analysis_records')
                    .select('*')
                    .eq('sample_definition_id', sampleDefinitionId)
                    .gte('scheduled_time', hotStart.toISOString())
                    .order('scheduled_time', { ascending: false })
                    .then(res => {
                        if (res.error) throw res.error;
                        hotRecords = res.data as AnalysisRecord[];
                    })
              );
          }

          if (needsCold) {
              // Fetch from Archive Service
              // The archive endpoint should handle filtering
              const coldEnd = cutoffDate; 
              promises.push(
                  archiveClient.getRecords(sampleDefinitionId, startDate, coldEnd)
                    .then(data => {
                        coldRecords = data;
                    })
              );
          }

          await Promise.all(promises);

          // 3. Merge and Sort
          const combined = [...hotRecords, ...coldRecords];
          // Re-sort because merge might have messed up order
          return combined.sort((a, b) => 
            new Date(b.scheduled_time).getTime() - new Date(a.scheduled_time).getTime()
          );

      } catch (error) {
          console.error("Hybrid Fetch Error:", error);
          throw error;
      }
  },

  save: async (record: AnalysisRecord) => {
    // Saves always go to Hot Storage (Supabase)
    const { id, ...payload } = record;
    const isPhantom = id.startsWith('phantom-');
    
    // Ensure `production_values` is not undefined before saving
    const finalPayload = {
      ...payload,
      production_values: payload.production_values || {}
    };

    const upsertData = isPhantom ? finalPayload : record;
    
    const { data, error } = await supabase
        .from('analysis_records')
        .upsert(upsertData)
        .select()
        .single();
    
    if (error) throw error;
    return data as AnalysisRecord;
  }
};

// --- ORGANIZATION SERVICE ---
export const orgService = {
  getShifts: async () => {
    const { data, error } = await supabase.from('shifts').select('*').order('code');
    if (error) throw error;
    return data as Shift[];
  },
  createShift: async (shift: Partial<Shift>) => {
      const { data, error } = await supabase.from('shifts').insert(shift).select().single();
      if (error) throw error;
      return data;
  },
  deleteShift: async (id: string) => {
      const { error } = await supabase.from('shifts').delete().eq('id', id);
      if (error) throw error;
  },
  
  getOperators: async () => {
    const { data, error } = await supabase.from('operators').select('*').order('name');
    if (error) throw error;
    return data as Operator[];
  },
  getActiveOperators: async () => {
    const { data, error } = await supabase.from('operators').select('*').eq('is_active', true).order('name');
    if (error) throw error;
    return data as Operator[];
  },
  createOperator: async (op: Partial<Operator>) => {
      const { data, error } = await supabase.from('operators').insert(op).select().single();
      if (error) throw error;
      return data;
  },
  updateOperator: async (id: string, updates: Partial<Operator>) => {
      const { error } = await supabase.from('operators').update(updates).eq('id', id);
      if (error) throw error;
  },
  deleteOperator: async (id: string) => {
      const { error } = await supabase.from('operators').delete().eq('id', id);
      if (error) throw error;
  },

  // NEW: Sample Categories
  getSampleCategories: async () => {
    const { data, error } = await supabase.from('sample_categories').select('*').order('name');
    if (error) throw error;
    return data as SampleCategoryDefinition[];
  },
  createSampleCategory: async (name: string) => {
      const { data, error } = await supabase.from('sample_categories').insert({ name }).select().single();
      if (error) throw error;
      return data;
  },
  deleteSampleCategory: async (id: string) => {
      const { error } = await supabase.from('sample_categories').delete().eq('id', id);
      if (error) throw error;
  },

  // NEW: Product Types
  getProductTypes: async () => {
    const { data, error } = await supabase.from('product_types').select('*').order('name');
    if (error) throw error;
    return data as ProductType[];
  },
  createProductType: async (name: string) => {
      const { data, error } = await supabase.from('product_types').insert({ name }).select().single();
      if (error) throw error;
      return data;
  },
  deleteProductType: async (id: string) => {
      const { error } = await supabase.from('product_types').delete().eq('id', id);
      if (error) throw error;
  },
};

export const api = {
  auth: authService,
  plants: plantService,
  units: unitService,
  subUnits: subUnitService,
  samples: sampleService,
  parameters: parameterService,
  templates: templateService,
  records: recordService,
  org: orgService,
  system: systemService
};
