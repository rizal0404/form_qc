import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import fs from 'fs';

dotenv.config({ path: '.env.local' });
dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing credentials");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function main() {
  const { data, error } = await supabase
    .from('analysis_parameters')
    .select('name, code, parameter_type, is_calculated, category')
    .limit(10);
    
  if (error) {
    console.error(error);
  } else {
    fs.writeFileSync('params.json', JSON.stringify(data, null, 2));
    console.log("Written to params.json");
  }
}

main();
