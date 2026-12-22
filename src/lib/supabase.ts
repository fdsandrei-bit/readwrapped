import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// URL e anon key são públicas por natureza (ficam no navegador); quem protege os dados é a RLS do banco.
// Sem as duas variáveis, o app funciona em "modo local" (tudo no localStorage), como antes.
let client: SupabaseClient | null | undefined;

export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
  client = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
  return client;
}
