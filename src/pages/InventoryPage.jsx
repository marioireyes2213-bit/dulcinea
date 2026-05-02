import React, { useState, useEffect } from 'react';
import { PackagePlus, Clock } from 'lucide-react';
import { supabase } from '../supabaseClient';

const InventoryPage = () => {
  const [inventory, setInventory] = useState([]);
  const [logs, setLogs] = useState([]);
  const [restockModalOpen, setRestockModalOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [qty, setQty] = useState('');
  const [cost, setCost] = useState('');

  const loadData = async () => {
    const { data: inv } = await supabase.from('inventory').select('*').order('name');
    if (inv) setInventory(inv);

    const { data: logData } = await supabase
      .from('inventory_logs')
      .select('*, inventory(name, unit)')
      .order('created_at', { ascending: false })
      .limit(20);
      
    if (logData) {
      setLogs(logData.map(l => ({
        ...l,
        inventory_name: l.inventory?.name,
        unit: l.inventory?.unit
      })));
    }
  };

  useEffect(() => {
    let realtimeChannel;
    let retryTimeout;

    loadData();

    const setupSubscriptions = () => {
      realtimeChannel = supabase.channel('inventory-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory' }, loadData)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory_logs' }, loadData)
        .subscribe((status, err) => {
          if (status === 'CHANNEL_ERROR' || status === 'CLOSED') {
            console.error('Error de red en tiempo real, reintentando en 5s...');
            clearTimeout(retryTimeout);
            retryTimeout = setTimeout(() => {
              supabase.removeChannel(realtimeChannel);
              setupSubscriptions();
            }, 5000);
          }
        });
    };

    setupSubscriptions();

    return () => {
      clearTimeout(retryTimeout);
      if (realtimeChannel) supabase.removeChannel(realtimeChannel);
    };
  }, []);

  const handleRestock = async (e) => {
    e.preventDefault();
    if (!selectedItem || !qty) return;
    
    try {
      const q = parseFloat(qty);
      const c = parseFloat(cost) || 0;

      await supabase.from('inventory_logs').insert({
        inventory_id: selectedItem.id,
        quantity_added: q,
        cost: c
      });

      await supabase.from('inventory').update({
        current_stock: selectedItem.current_stock + q
      }).eq('id', selectedItem.id);

      if (c > 0) {
        const { data: activeShift } = await supabase.from('shifts').select('id').eq('status', 'open').limit(1).single();
        if (activeShift) {
          await supabase.from('expenses').insert({
            shift_id: activeShift.id,
            type: `Reabastecimiento: ${selectedItem.name}`,
            amount: c
          });
        }
      }

      setRestockModalOpen(false);
      setSelectedItem(null);
      setQty('');
      setCost('');
      loadData();
    } catch (err) {
      console.error(err);
      alert('Error al reabastecer');
    }
  };

  const getProgressColor = (current, threshold) => {
    if (current <= threshold) return 'var(--danger)';
    if (current <= threshold * 1.5) return 'var(--warning)';
    return 'var(--success)';
  };

  return (
    <div style={{ padding: '2rem', maxWidth: '1000px', margin: '0 auto', paddingBottom: '100px' }}>
      <h1 className="text-2xl font-bold mb-6">Control de Inventario</h1>
      
      <div className="grid" style={{ display: 'grid', gap: '1.5rem', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
        {inventory.map(item => {
          const isLow = item.current_stock <= item.low_threshold;
          const maxCapacity = Math.max(item.current_stock, item.low_threshold * 3, 10);
          const percentage = Math.min((item.current_stock / maxCapacity) * 100, 100);
          const color = getProgressColor(item.current_stock, item.low_threshold);

          return (
            <div key={item.id} className="card flex flex-col gap-4">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-bold text-xl">{item.name}</div>
                  <div className="text-muted text-sm">Alerta al bajar de {item.low_threshold} {item.unit}</div>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-bold" style={{ color }}>
                    {item.current_stock.toFixed(1)}
                  </div>
                  <div className="text-muted font-bold uppercase text-sm tracking-wider">{item.unit}</div>
                </div>
              </div>

              {/* Progress Bar */}
              <div style={{ width: '100%', height: '8px', backgroundColor: 'var(--border)', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
                <div style={{ width: `${percentage}%`, height: '100%', backgroundColor: color, transition: 'width 0.5s ease-out' }}></div>
              </div>

              <button 
                className="btn btn-outline w-full mt-2" 
                onClick={() => { setSelectedItem(item); setRestockModalOpen(true); }}
              >
                <PackagePlus size={18} /> Reabastecer
              </button>
            </div>
          );
        })}
      </div>

      <h2 className="text-xl font-bold mt-10 mb-4 flex items-center gap-2">
        <Clock size={24} /> Historial de Entradas
      </h2>
      <div className="card flex flex-col gap-0 p-0 overflow-hidden" style={{ padding: 0 }}>
        {logs.map((log, idx) => (
          <div key={log.id} className="flex justify-between items-center" style={{ padding: '1.25rem', borderBottom: idx === logs.length - 1 ? 'none' : '1px solid var(--border)' }}>
            <div>
              <div className="font-bold text-lg">Ingresó {log.inventory_name}</div>
              <div className="text-muted text-sm">{new Date(log.created_at).toLocaleString()}</div>
            </div>
            <div className="text-right">
              <div className="font-bold text-xl text-success">+{log.quantity_added} {log.unit}</div>
              {log.cost > 0 && <div className="text-danger text-sm font-bold">Costo: ${log.cost.toLocaleString()}</div>}
            </div>
          </div>
        ))}
        {logs.length === 0 && <p className="text-center text-muted p-8">No hay registros de reabastecimiento.</p>}
      </div>

      {/* Restock Modal */}
      {restockModalOpen && selectedItem && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <form className="card flex flex-col gap-4" style={{ width: '90%', maxWidth: '400px', padding: '2rem' }} onSubmit={handleRestock}>
            <h2 className="text-2xl font-bold">Reabastecer {selectedItem.name}</h2>
            
            <div>
              <label className="text-muted font-bold text-sm mb-2 block">Cantidad a ingresar ({selectedItem.unit})</label>
              <input type="number" step="0.1" required className="input text-xl" value={qty} onChange={e => setQty(e.target.value)} placeholder="0.0" autoFocus />
            </div>

            <div>
              <label className="text-muted font-bold text-sm mb-2 block">Costo total ($) <span className="font-normal">(Opcional)</span></label>
              <input type="number" className="input text-xl" value={cost} onChange={e => setCost(e.target.value)} placeholder="0" />
              <p className="text-xs text-muted mt-2">Si ingresas un costo, se agregará automáticamente a los Gastos del turno.</p>
            </div>
            
            <div className="flex gap-4 mt-4">
              <button type="button" className="btn btn-secondary flex-1" onClick={() => { setRestockModalOpen(false); setSelectedItem(null); }}>Cancelar</button>
              <button type="submit" className="btn btn-primary flex-1">Confirmar</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default InventoryPage;
