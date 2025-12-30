
import { supabase } from './supabaseClient';
import { archiveClient } from './archiveClient';
import {
  Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter,
  AnalysisRecord, ParameterTemplate, Shift, Operator, AppSetting, ArchivingLog,
  SampleCategoryDefinition, ProductType, GoogleSettings, ExportLog, TimeSettings, UserProfile, UserRole, AccessRules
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
  signUp: (email: string, password: string, options?: { data?: any }) =>
    supabase.auth.signUp({ email, password, options }),
  signOut: () => supabase.auth.signOut(),
  signInWithGoogle: () => supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin
    }
  }),

  // Profile Management with timeout protection and caching
  getUserProfile: async (userId: string, forceRefresh = false): Promise<UserProfile> => {
    const cacheKey = `cemlab_profile_${userId}`;

    // Return cached profile if available and not forcing refresh
    if (!forceRefresh) {
      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          const profile = JSON.parse(cached) as UserProfile;
          console.log(`📋 Profile loaded from cache: ${profile.full_name} (${profile.role})`);
          return profile;
        }
      } catch (e) {
        // Cache read error, proceed with fetch
      }
    }

    console.log(`📋 Fetching profile from database for user: ${userId}`);

    // Create a timeout promise (15 seconds - more realistic for slow networks/VPN)
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Profile fetch timeout after 15 seconds')), 15000)
    );

    // Create the actual fetch promise
    const fetchPromise = supabase.from('user_profiles').select('*').eq('id', userId).single();

    try {
      // Race between fetch and timeout
      const { data, error } = await Promise.race([fetchPromise, timeoutPromise]) as any;

      if (error) {
        console.warn("⚠️ Profile fetch error:", error.message);
        // Throw error instead of returning guest - let caller decide fallback
        throw new Error(`Profile fetch failed: ${error.message}`);
      }

      // Cache the profile on success
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify(data));
      } catch (e) {
        // Cache write error, continue without caching
      }

      console.log(`✅ Profile loaded: ${data.full_name} (${data.role})`);
      return data as UserProfile;
    } catch (err: any) {
      console.error("❌ Profile fetch failed:", err.message);
      // Throw error - caller should preserve existing profile or fallback
      throw err;
    }
  },

  // Clear profile cache (call on sign out)
  clearProfileCache: () => {
    const keys = Object.keys(sessionStorage).filter(k => k.startsWith('cemlab_profile_'));
    keys.forEach(k => sessionStorage.removeItem(k));
    console.log('🗑️ Profile cache cleared');
  }
};

// --- USER MANAGEMENT SERVICE (ADMIN) ---
export const userService = {
  getAll: async () => {
    const { data, error } = await supabase.from('user_profiles').select('*').order('full_name');
    if (error) throw error;
    return data as UserProfile[];
  },
  updateRole: async (userId: string, newRole: UserRole) => {
    const { error } = await supabase.from('user_profiles').update({ role: newRole }).eq('id', userId);
    if (error) throw error;
  },
  // NEW: Update granular access rules
  updateAccess: async (userId: string, rules: AccessRules) => {
    const { error } = await supabase.from('user_profiles').update({ access_rules: rules }).eq('id', userId);
    if (error) throw error;
  }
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
  getTimeSettings: async (): Promise<TimeSettings> => {
    const { data, error } = await supabase.from('app_settings').select('key, value').in('key', ['timezone', 'day_changeover_time']);
    if (error) throw error;
    const settings = data.reduce((acc, { key, value }) => ({ ...acc, [key]: value }), {} as any);
    return {
      timezone: settings['timezone'] || 'UTC',
      day_changeover_time: settings['day_changeover_time'] || '00:00',
    };
  },
  updateTimeSettings: async (settings: TimeSettings) => {
    const updates = [
      { key: 'timezone', value: settings.timezone },
      { key: 'day_changeover_time', value: settings.day_changeover_time },
    ];
    const { error } = await supabase.from('app_settings').upsert(updates);
    if (error) throw error;
  },
  getArchivingLogs: async () => {
    const { data, error } = await supabase.from('archiving_logs').select('*').order('executed_at', { ascending: false }).limit(5);
    if (error) throw error;
    return data as ArchivingLog[];
  },
  getExportLogs: async (): Promise<ExportLog[]> => {
    const { data, error } = await supabase.from('export_logs').select('*').order('executed_at', { ascending: false }).limit(5);
    if (error) throw error;
    return data as ExportLog[];
  },
  runManualArchiver: async () => {
    const { data, error } = await supabase.functions.invoke('archiver', {
      body: { manual: true }
    });
    if (error) throw error;
    return data;
  },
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
  saveGoogleToken: async (refreshToken: string, session: any) => {
    // IMPORTANT: Session must be passed from caller to avoid calling getSession()
    // which can trigger auth recovery/refresh and cause event loops
    if (!session?.access_token) {
      throw new Error('Valid session with access_token is required');
    }

    const { error } = await supabase.functions.invoke('set-google-token', {
      body: {
        refreshToken,
        accessToken: session.access_token,
        email: session.user?.email
      }
    });
    if (error) throw error;
  },
  disconnectGoogleAccount: async () => {
    const { error } = await supabase.from('app_settings').delete().in('key', ['google_refresh_token', 'google_auth_email']);
    if (error) throw error;
  },
};

// --- ANALYSIS RECORD SERVICE (HYBRID HOT/COLD) ---
export const recordService = {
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

  getRawByDateRange: async (sampleDefinitionId: string, startDate: Date, endDate: Date) => {
    let retentionDays = DEFAULT_RETENTION_DAYS;
    try {
      const { data } = await supabase.from('app_settings').select('value').eq('key', 'retention_days').maybeSingle();
      if (data) retentionDays = parseInt(data.value);
    } catch (e) {
      console.warn('Using default retention');
    }

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

    let hotRecords: AnalysisRecord[] = [];
    let coldRecords: AnalysisRecord[] = [];

    const needsCold = startDate < cutoffDate;
    const needsHot = endDate > cutoffDate;

    try {
      const promises = [];

      if (needsHot) {
        const hotStart = startDate > cutoffDate ? startDate : cutoffDate;
        promises.push(
          supabase
            .from('analysis_records')
            .select('*')
            .eq('sample_definition_id', sampleDefinitionId)
            .gte('scheduled_time', hotStart.toISOString())
            .lt('scheduled_time', endDate.toISOString())
            .order('scheduled_time', { ascending: false })
            .then(res => {
              if (res.error) throw res.error;
              hotRecords = res.data as AnalysisRecord[];
            })
        );
      }

      if (needsCold) {
        const coldEnd = endDate < cutoffDate ? endDate : cutoffDate;
        promises.push(
          archiveClient.getRecords(sampleDefinitionId, startDate, coldEnd)
            .then(data => {
              coldRecords = data;
            })
        );
      }

      await Promise.all(promises);

      const combined = [...hotRecords, ...coldRecords];
      return combined.sort((a, b) =>
        new Date(b.scheduled_time).getTime() - new Date(a.scheduled_time).getTime()
      );

    } catch (error) {
      console.error("Hybrid Fetch Error:", error);
      throw error;
    }
  },

  getAggregatedReport: async (sampleId: string, startDate: Date, endDate: Date, interval: 'hourly' | 'daily' | 'monthly', changeoverTime: string) => {
    const { data, error } = await supabase.rpc('get_aggregated_report', {
      p_sample_id: sampleId,
      p_start_date: startDate.toISOString(),
      p_end_date: endDate.toISOString(),
      p_interval: interval,
      p_changeover_time: changeoverTime
    });

    if (error) throw error;

    // Map the RPC result to our frontend types
    return data.map((row: any) => ({
      id: row.time_bucket,
      _timeLabel: row.time_bucket,
      scheduled_time: row.time_bucket,
      status: 'aggregated',
      values: row.avg_values,
      notes: `Aggregated (${row.record_count} records)`
    })) as any[];
  },

  save: async (record: AnalysisRecord) => {
    const { id, ...payload } = record;
    // Check if ID is a phantom or missing (which means it's a new record)
    const isPhantom = id ? id.startsWith('phantom-') : true;

    const finalPayload = {
      ...payload,
      production_values: payload.production_values || {}
    };

    const upsertData = (isPhantom && id) ? { ...finalPayload } : (isPhantom && !id ? finalPayload : record);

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
  updateShift: async (id: string, updates: Partial<Shift>) => {
    const { error } = await supabase.from('shifts').update(updates).eq('id', id);
    if (error) throw error;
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
  updateSampleCategory: async (id: string, name: string) => {
    const { error } = await supabase.from('sample_categories').update({ name }).eq('id', id);
    if (error) throw error;
  },
  deleteSampleCategory: async (id: string) => {
    const { error } = await supabase.from('sample_categories').delete().eq('id', id);
    if (error) throw error;
  },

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
  updateProductType: async (id: string, name: string) => {
    const { error } = await supabase.from('product_types').update({ name }).eq('id', id);
    if (error) throw error;
  },
  deleteProductType: async (id: string) => {
    const { error } = await supabase.from('product_types').delete().eq('id', id);
    if (error) throw error;
  },
};

export const api = {
  auth: authService,
  users: userService,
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
