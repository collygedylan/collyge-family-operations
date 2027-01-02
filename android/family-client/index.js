import { createClient } from '@supabase/supabase-js';

export const serviceName = 'Supabase';

export function createFamilyClient() {
  return createClient('https://rawailbbirtlsfuhjdmb.supabase.co', FAMILY_PUBLIC_KEY, {
    auth: { storage: sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
}
