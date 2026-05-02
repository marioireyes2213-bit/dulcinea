const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://iizephudjxksajddztrc.supabase.co';
const supabaseKey = 'sb_publishable_hHycPZiRKhGilQl7en11Ug_0EBGVsDE';
const supabase = createClient(supabaseUrl, supabaseKey);

async function test() {
  const { data, error } = await supabase.from('orders').insert({
    table_id: 1,
    status: 'cancelled|Fue un error',
    total: 0,
    waiter_name: 'test'
  }).select();
  console.log('Orders insert test:', data, 'Error:', error);
}
test();
