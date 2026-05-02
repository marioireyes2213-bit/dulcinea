import React, { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { TrendingUp, TrendingDown, DollarSign, Banknote } from 'lucide-react';
import { supabase } from '../supabaseClient';

const DashboardPage = () => {
  const [data, setData] = useState(null);
  const [shiftData, setShiftData] = useState(null);
  const [filter, setFilter] = useState('week');
  const [isShiftModalOpen, setShiftModalOpen] = useState(false);
  const [actualCash, setActualCash] = useState('');

  const fetchData = async () => {
    const now = new Date();
    let startDate = new Date();
    if (filter === 'day') {
      startDate.setHours(0,0,0,0);
    } else if (filter === 'week') {
      startDate.setDate(now.getDate() - 7);
    } else if (filter === 'month') {
      startDate.setDate(now.getDate() - 30);
    }

    const { data: sales } = await supabase.from('sales').select('*, sale_items(quantity, products(name))').gte('created_at', startDate.toISOString());
    const { data: expenses } = await supabase.from('expenses').select('*').gte('created_at', startDate.toISOString());
    
    let totalSales = 0;
    let billCountsMap = {};
    let productCountsMap = {};

    (sales || []).forEach(s => {
      totalSales += s.total;
      if (s.payment_method === 'Efectivo' && s.amount_given) {
        billCountsMap[s.amount_given] = (billCountsMap[s.amount_given] || 0) + 1;
      }
      (s.sale_items || []).forEach(si => {
        const pName = si.products?.name;
        if (pName) {
          productCountsMap[pName] = (productCountsMap[pName] || 0) + si.quantity;
        }
      });
    });

    const totalExpenses = (expenses || []).reduce((sum, e) => sum + e.amount, 0);
    
    const topProducts = Object.entries(productCountsMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const billCounts = Object.entries(billCountsMap)
      .map(([amount_given, count]) => ({ amount_given: Number(amount_given), count }))
      .sort((a, b) => b.amount_given - a.amount_given);

    setData({
      totalSales,
      totalExpenses,
      profit: totalSales - totalExpenses,
      topProducts,
      billCounts
    });

    const { data: activeShift } = await supabase.from('shifts').select('*').eq('status', 'open').limit(1).single();
    if (activeShift) {
      const { data: shiftSales } = await supabase.from('sales').select('*').eq('shift_id', activeShift.id);
      const { data: shiftExpenses } = await supabase.from('expenses').select('*').eq('shift_id', activeShift.id);
      
      const sSales = shiftSales || [];
      const sExp = shiftExpenses || [];
      
      const cashSales = sSales.filter(s => s.payment_method === 'Efectivo').reduce((sum, s) => sum + s.total, 0);
      const transferSales = sSales.filter(s => s.payment_method === 'Transferencia').reduce((sum, s) => sum + s.total, 0);
      const cardSales = sSales.filter(s => s.payment_method === 'Tarjeta').reduce((sum, s) => sum + s.total, 0);
      const expSum = sExp.reduce((sum, e) => sum + e.amount, 0);
      
      setShiftData({
        shiftId: activeShift.id,
        initialCash: activeShift.initial_cash || 0,
        cashSales, transferSales, cardSales,
        expenses: expSum,
        expectedCash: (activeShift.initial_cash || 0) + cashSales - expSum
      });
    } else {
      setShiftData({ error: 'No hay turno activo' });
    }
  };

  useEffect(() => {
    let realtimeChannel;
    let retryTimeout;

    fetchData();

    const setupSubscriptions = () => {
      realtimeChannel = supabase.channel('dashboard-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, fetchData)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, fetchData)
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
  }, [filter]);

  const handleCloseShift = async () => {
    if (actualCash === '') return alert('Ingresa el efectivo contado');
    try {
      const userName = sessionStorage.getItem('pos_name') || 'Usuario Desconocido';
      await supabase.from('shifts').update({
        status: 'closed',
        closed_at: new Date().toISOString(),
        expected_cash: shiftData.expectedCash,
        actual_cash: parseFloat(actualCash),
        difference: parseFloat(actualCash) - shiftData.expectedCash,
        closed_by: userName
      }).eq('id', shiftData.shiftId);
      
      await supabase.from('shifts').insert({ status: 'open' });
      
      setShiftModalOpen(false);
      setActualCash('');
      alert('Turno cerrado exitosamente. Se ha abierto uno nuevo.');
      fetchData();
    } catch(e) {
      console.error(e);
      alert('Error de red');
    }
  };

  if (!data) return <div style={{ padding: '2rem' }} className="text-muted font-bold">Cargando gráficos...</div>;

  const chartData = [
    { name: 'Ventas', valor: data.totalSales, color: 'var(--success)' },
    { name: 'Gastos', valor: data.totalExpenses, color: 'var(--danger)' }
  ];

  return (
    <div style={{ padding: '2rem', maxWidth: '1000px', margin: '0 auto', paddingBottom: '100px' }}>
      <div className="flex justify-between items-center mb-6" style={{ flexWrap: 'wrap', gap: '1rem' }}>
        <h1 className="text-2xl font-bold">Resumen de Negocio</h1>
        <div className="flex gap-2">
          <button className={`btn ${filter === 'day' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setFilter('day')}>Hoy</button>
          <button className={`btn ${filter === 'week' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setFilter('week')}>Semana</button>
          <button className={`btn ${filter === 'month' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setFilter('month')}>Mes</button>
          <div style={{width: '1px', background: 'var(--border)', margin: '0 8px'}}></div>
          <button className="btn btn-primary" style={{backgroundColor: 'var(--danger)', border: 'none'}} onClick={() => setShiftModalOpen(true)}>Cerrar Caja</button>
        </div>
      </div>
      
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
        <div className="card flex gap-4 items-center" style={{ padding: '1.5rem' }}>
          <div className="bg-secondary rounded-full p-4" style={{ backgroundColor: '#ecfdf5' }}>
            <TrendingUp size={32} className="text-success" />
          </div>
          <div>
            <span className="text-muted text-sm font-bold uppercase tracking-wider">Ingresos</span>
            <div className="text-3xl font-bold mt-1">${data.totalSales.toLocaleString()}</div>
          </div>
        </div>
        
        <div className="card flex gap-4 items-center" style={{ padding: '1.5rem' }}>
          <div className="bg-secondary rounded-full p-4" style={{ backgroundColor: '#fef2f2' }}>
            <TrendingDown size={32} className="text-danger" />
          </div>
          <div>
            <span className="text-muted text-sm font-bold uppercase tracking-wider">Gastos</span>
            <div className="text-3xl font-bold mt-1">-${data.totalExpenses.toLocaleString()}</div>
          </div>
        </div>

        <div className="card flex gap-4 items-center" style={{ padding: '1.5rem', backgroundColor: data.profit >= 0 ? '#f0fdf4' : '#fef2f2', border: `1px solid ${data.profit >= 0 ? 'var(--success)' : 'var(--danger)'}` }}>
          <div className="rounded-full p-4" style={{ backgroundColor: 'white', boxShadow: 'var(--shadow-sm)' }}>
            <DollarSign size={32} className={data.profit >= 0 ? 'text-success' : 'text-danger'} />
          </div>
          <div>
            <span className="text-sm font-bold uppercase tracking-wider" style={{ color: data.profit >= 0 ? 'var(--success)' : 'var(--danger)' }}>Ganancia Neta</span>
            <div className={`text-4xl font-bold mt-1 ${data.profit >= 0 ? 'text-success' : 'text-danger'}`}>
              ${data.profit.toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      <div className="grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem' }}>
        
        <div className="card flex flex-col">
          <h2 className="text-xl font-bold mb-6">Ingresos vs Gastos</h2>
          <div style={{ flex: 1, minHeight: '300px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                <XAxis dataKey="name" stroke="var(--text-muted)" axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(val) => `$${val/1000}k`} stroke="var(--text-muted)" axisLine={false} tickLine={false} />
                <Tooltip 
                  formatter={(val) => `$${val.toLocaleString()}`} 
                  cursor={{fill: 'var(--secondary)'}}
                  contentStyle={{ borderRadius: 'var(--radius-md)', border: 'none', boxShadow: 'var(--shadow)' }}
                />
                <Bar dataKey="valor" radius={[8, 8, 0, 0]} maxBarSize={60}>
                  {chartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <h2 className="text-xl font-bold mb-4">Productos Estrella</h2>
          <div className="flex flex-col gap-2">
            {data.topProducts.map((p, i) => (
              <div key={i} className="flex justify-between items-center" style={{ padding: '1rem', backgroundColor: 'var(--background)', borderRadius: 'var(--radius-sm)' }}>
                <div className="flex items-center gap-3">
                  <div className="font-bold text-lg w-6 h-6 flex items-center justify-center rounded-full bg-surface text-primary" style={{ boxShadow: 'var(--shadow-sm)' }}>{i + 1}</div>
                  <span className="font-bold text-lg">{p.name}</span>
                </div>
                <span className="text-xl font-bold text-primary">{p.count} <span className="text-muted text-sm font-normal">uds</span></span>
              </div>
            ))}
            {data.topProducts.length === 0 && (
              <div className="text-center p-8 text-muted bg-background rounded-lg mt-4">
                No hay ventas en este periodo.
              </div>
            )}
          </div>
        </div>
        <div className="card">
          <h2 className="text-xl font-bold mb-4">Arqueo de Billetes (Efectivo)</h2>
          <p className="text-muted text-sm mb-4">Billetes exactos entregados por los clientes en caja.</p>
          <div className="flex flex-col gap-2">
            {data.billCounts && data.billCounts.length > 0 ? data.billCounts.map((b, i) => (
              <div key={i} className="flex justify-between items-center" style={{ padding: '1rem', backgroundColor: 'var(--background)', borderRadius: 'var(--radius-sm)' }}>
                <div className="flex items-center gap-3">
                  <Banknote size={24} className="text-success" />
                  <span className="font-bold text-lg">Billetes de ${b.amount_given.toLocaleString()}</span>
                </div>
                <span className="text-xl font-bold text-success">{b.count} <span className="text-muted text-sm font-normal">uds</span></span>
              </div>
            )) : (
              <div className="text-center p-8 text-muted bg-background rounded-lg mt-4">
                No hay pagos en efectivo registrados.
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Cierre de Caja Modal */}
      {isShiftModalOpen && shiftData && !shiftData.error && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className="card flex flex-col gap-4" style={{ width: '90%', maxWidth: '500px', padding: '2rem' }}>
            <h2 className="text-2xl font-bold text-center">Cierre de Caja</h2>
            
            <div className="flex flex-col gap-2 mt-4">
              <div className="flex justify-between text-primary"><span>Base Inicial:</span> <b>${shiftData.initialCash.toLocaleString()}</b></div>
              <div className="flex justify-between"><span>Ventas Efectivo:</span> <b>${shiftData.cashSales.toLocaleString()}</b></div>
              <div className="flex justify-between text-muted text-sm"><span>Transferencias:</span> <b>${shiftData.transferSales.toLocaleString()}</b></div>
              <div className="flex justify-between text-muted text-sm"><span>Tarjetas:</span> <b>${shiftData.cardSales.toLocaleString()}</b></div>
              <div className="flex justify-between"><span>Gastos (Retirados de caja):</span> <b className="text-danger">-${shiftData.expenses.toLocaleString()}</b></div>
              
              <div className="border-t border-border my-2"></div>
              
              <div className="flex justify-between text-lg">
                <span>Efectivo Esperado en Caja:</span> 
                <b className="text-primary">${shiftData.expectedCash.toLocaleString()}</b>
              </div>
            </div>

            <div className="mt-4">
              <label className="text-sm font-bold text-muted block mb-2">Efectivo Real Contado:</label>
              <input 
                type="number" 
                className="input text-xl font-bold text-center" 
                style={{ height: '60px' }} 
                value={actualCash} 
                onChange={e => setActualCash(e.target.value)} 
                placeholder="0" 
              />
            </div>

            {actualCash !== '' && (
              <div className="flex justify-between items-center p-4 rounded-xl mt-2" style={{ backgroundColor: (parseFloat(actualCash) - shiftData.expectedCash) >= 0 ? 'var(--success)' : 'var(--danger)', color: 'white' }}>
                <span className="text-lg font-bold">{(parseFloat(actualCash) - shiftData.expectedCash) >= 0 ? 'Sobrante' : 'Faltante'}</span>
                <span className="text-2xl font-bold">${Math.abs(parseFloat(actualCash) - shiftData.expectedCash).toLocaleString()}</span>
              </div>
            )}

            <div className="flex gap-4 mt-4">
              <button className="btn btn-secondary flex-1" onClick={() => setShiftModalOpen(false)}>Cancelar</button>
              <button className="btn btn-primary flex-1" style={{ backgroundColor: 'var(--danger)', border: 'none' }} onClick={handleCloseShift}>
                Confirmar Cierre
              </button>
            </div>
          </div>
        </div>
      )}
      
      {isShiftModalOpen && shiftData && shiftData.error && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className="card flex flex-col gap-4 items-center" style={{ width: '90%', maxWidth: '400px', padding: '2rem' }}>
            <h2 className="text-xl font-bold text-center">{shiftData.error}</h2>
            <button className="btn btn-secondary mt-4 w-full" onClick={() => setShiftModalOpen(false)}>Cerrar</button>
          </div>
        </div>
      )}

    </div>
  );
};

export default DashboardPage;
