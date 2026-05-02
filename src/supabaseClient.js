import { createClient } from '@supabase/supabase-js';

// Usar variables de entorno de Vite (.env) con un fallback a las credenciales originales por seguridad durante la transición
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://iizephudjxksajddztrc.supabase.co';
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hHycPZiRKhGilQl7en11Ug_0EBGVsDE';

export const supabase = createClient(supabaseUrl, supabaseKey);
