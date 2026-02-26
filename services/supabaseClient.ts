
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../constants';

// Initialize the Supabase client ONLY when credentials are available.
// In REST-only deployments (VPS with VITE_API_PROVIDER=rest), SUPABASE_URL
// will be empty and we skip initialization to avoid the "supabaseUrl is required" error.
function initSupabase(): SupabaseClient | null {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        console.warn('[supabaseClient] SUPABASE_URL not set — Supabase client disabled (using REST API)');
        return null;
    }
    return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
            storageKey: 'cemlab-auth',
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
        }
    });
}

export const supabase = initSupabase() as SupabaseClient;

/**
 * SQL SCHEMA REFERENCE (For User to Run in Supabase SQL Editor):
 * 
 * -- Enable RLS
 * alter table if exists plants enable row level security;
 * -- (Repeat for all tables)
 * 
 * create table plants (id uuid default gen_random_uuid() primary key, name text);
 * create table units (id uuid default gen_random_uuid() primary key, plant_id uuid references plants(id) on delete cascade, name text);
 * create table sub_units (id uuid default gen_random_uuid() primary key, unit_id uuid references units(id) on delete cascade, name text);
 * 
 * -- Updated Sample Definitions with is_active
 * create table sample_definitions (id uuid default gen_random_uuid() primary key, sub_unit_id uuid references sub_units(id) on delete cascade, name text, category text, product_type text, schedule_interval_hours int, is_active boolean default true);
 * 
 * -- NEW: Parameter Library Table with unique code and category
 * create table parameter_templates (id uuid default gen_random_uuid() primary key, name text, code text unique, unit text, is_calculated boolean, formula text, category text default 'Manual');
 * 
 * -- Updated Parameters with is_displayed_on_card and parameter_type
 * create table parameters (id uuid default gen_random_uuid() primary key, sample_definition_id uuid references sample_definitions(id), name text, code text, unit text, is_calculated boolean, formula text, order_index int, min_valid float, max_valid float, is_displayed_on_card boolean default false, parameter_type text default 'quality');
 * 
 * -- Updated records table with production_values
 * create table analysis_records (id uuid default gen_random_uuid() primary key, sample_definition_id uuid references sample_definitions(id), scheduled_time timestamptz, collected_time timestamptz, status text, shift text, operator text, values jsonb, production_values jsonb, notes text, created_at timestamptz default now());
 * 
 * -- NEW: Organization Tables
 * create table shifts (id uuid default gen_random_uuid() primary key, name text, code text, start_time text, end_time text);
 * create table operators (id uuid default gen_random_uuid() primary key, name text, employee_code text, is_active boolean default true);
 * create table sample_categories (id uuid default gen_random_uuid() primary key, name text unique);
 * create table product_types (id uuid default gen_random_uuid() primary key, name text unique);
 * 
 * -- Policies (Simplified for demo)
 * create policy "Public Access" on plants for select using (true);
 * create policy "Public Access" on parameter_templates for select using (true);
 * create policy "Public Access" on sample_categories for select using (true);
 * create policy "Public Access" on product_types for select using (true);
 * -- In production, strictly lock down write access
 */