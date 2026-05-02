const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://iizephudjxksajddztrc.supabase.co';
const supabaseKey = 'sb_publishable_hHycPZiRKhGilQl7en11Ug_0EBGVsDE';

const supabase = createClient(supabaseUrl, supabaseKey);

async function test() {
  // Intenta un select otra vez a ver si era RLS en select
  const { data: d1, error: e1 } = await supabase.from('tables').select('*');
  console.log('Select Data:', d1, 'Error:', e1);
}

test();
