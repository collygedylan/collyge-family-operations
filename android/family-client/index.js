import { createClient } from '@supabase/supabase-js';

export function createFamilyClient() {
  return createClient('https://rawailbbirtlsfuhjdmb.supabase.co', FAMILY_PUBLIC_KEY, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false }
  });
}
