const { createClient } = require('@supabase/supabase-js');

let supabaseClient = null;

const getSupabase = () => {
  if (supabaseClient) return supabaseClient;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_KEY;

  if (!url || !key || url.includes('your-project') || key.includes('your-')) {
    return null;
  }

  supabaseClient = createClient(url, key, {
    auth: { persistSession: false },
  });
  return supabaseClient;
};

const isSupabaseConfigured = () => Boolean(getSupabase());

// Map row { id, ... } -> { _id: id, id, ... } agar kompatibel dengan frontend
const mapRow = (row) => {
  if (!row) return row;
  return { _id: row.id, ...row };
};

module.exports = {
  getSupabase,
  isSupabaseConfigured,
  mapRow,
};
