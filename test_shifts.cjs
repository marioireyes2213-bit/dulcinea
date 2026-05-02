const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://iizephudjxksajddztrc.supabase.co';
const supabaseKey = 'sb_publishable_hHycPZiRKhGilQl7en11Ug_0EBGVsDE';
const supabase = createClient(supabaseUrl, supabaseKey);

async function test() {
  const { data, error } = await supabase.from('shifts').select('*').limit(1);
  console.log('Shifts:', data, 'Error:', error);
}
test();
