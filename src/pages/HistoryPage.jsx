import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';

const HistoryPage = () => {
  const [sales, setSales] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [filter, setFilter] = useState('day'); // 'day', 'week', 'month'
  const [activeTab, setActiveTab] = useState('ventas'); // 'ventas', 'turnos'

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

    // Fetch Sales with nested items
    const { data: salesData } = await supabase
      .from('sales')
      .select('*, sale_items(*, products(name), extras(name))')
      .gte('created_at', startDate.toISOString())
      .order('created_at', { ascending: false });

    // Fetch Expenses
    const { data: expensesData } = await supabase
      .from('expenses')
      .select('*')
      .gte('created_at', startDate.toISOString());

    // Fetch Closed Shifts
    const { data: shiftsData } = await supabase
      .from('shifts')
      .select('*')
      .eq('status', 'closed')
      .gte('closed_at', startDate.toISOString())
      .order('closed_at', { ascending: false });
      
    if (shiftsData) setShifts(shiftsData);

    const totalSales = (salesData || []).reduce((sum, s) => sum + s.total, 0);
    const totalExpenses = (expensesData || []).reduce((sum, e) => sum + e.amount, 0);

    const formattedSales = (salesData || []).map(s => ({
      ...s,
      items: (s.sale_items || []).map(si => ({
        quantity: si.quantity,
        price: si.price,
        product_name: si.products?.name,
        extra_name: si.extras?.name
      }))
    }));

    setSales(formattedSales);
    setSummary({
      totalSales,
      totalExpenses,
      profit: totalSales - totalExpenses
    });
  };

  useEffect(() => {
    let realtimeChannel;
    let retryTimeout;

    fetchData();

    const setupSubscriptions = () => {
      realtimeChannel = supabase.channel('history-realtime')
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

  return (
    <div style={{ padding: '2rem', maxWidth: '800px', margin: '0 auto' }}>
      <div className="flex justify-between items-center mb-6" style={{ flexWrap: 'wrap', gap: '1rem' }}>
        <h1 className="text-2xl font-bold">Control Financiero</h1>
        <div className="flex gap-2">
          <button className={`btn ${filter === 'day' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setFilter('day')}>Hoy</button>
          <button className={`btn ${filter === 'week' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setFilter('week')}>Semana</button>
          <button className={`btn ${filter === 'month' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setFilter('month')}>Mes</button>
        </div>
      </div>

      <div className="flex gap-4 mb-6 border-b border-border">
        <button 
          className={`pb-2 px-4 font-bold text-lg ${activeTab === 'ventas' ? 'text-primary border-b-2 border-primary' : 'text-muted'}`}
          onClick={() => setActiveTab('ventas')}
        >
          Ventas Individuales
        </button>
        <button 
          className={`pb-2 px-4 font-bold text-lg ${activeTab === 'turnos' ? 'text-primary border-b-2 border-primary' : 'text-muted'}`}
          onClick={() => setActiveTab('turnos')}
        >
          Arqueos de Caja
        </button>
      </div>

      {/* Resumen Superior */}
      {summary && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
          <div className="card flex flex-col items-center justify-center p-4">
            <span className="text-muted font-bold text-lg">Ventas Totales</span>
            <span className="text-3xl font-bold mt-2">${summary.totalSales.toLocaleString()}</span>
          </div>
          <div className="card flex flex-col items-center justify-center p-4">
            <span className="text-muted font-bold text-lg">Gastos Totales</span>
            <span className="text-3xl font-bold mt-2 text-danger">-${summary.totalExpenses.toLocaleString()}</span>
          </div>
          <div className="card flex flex-col items-center justify-center p-4" style={{ backgroundColor: summary.profit >= 0 ? '#f0fdf4' : '#fef2f2', border: `1px solid ${summary.profit >= 0 ? 'var(--success)' : 'var(--danger)'}` }}>
            <span className="text-muted font-bold text-lg" style={{ color: summary.profit >= 0 ? 'var(--success)' : 'var(--danger)' }}>Ganancia Neta</span>
            <span className={`text-4xl font-bold mt-2 ${summary.profit >= 0 ? 'text-success' : 'text-danger'}`}>
              ${summary.profit.toLocaleString()}
            </span>
          </div>
        </div>
      )}

      {activeTab === 'ventas' && (
        <>
          <h2 className="text-xl font-bold mb-4">Detalle de Ventas</h2>
          <div className="card flex flex-col gap-4">
            {sales.map(s => (
              <div key={s.id} className="flex flex-col" style={{ paddingBottom: '1rem', borderBottom: '1px solid var(--border)' }}>
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <div className="font-bold text-lg">Venta #{s.id}</div>
                    <div className="text-muted text-sm">{new Date(s.created_at).toLocaleString()}</div>
                    <div className="text-muted text-sm mt-1">
                      🏷️ {s.payment_method}
                      {s.payment_method === 'Efectivo' && s.amount_given && (
                        <span className="ml-2 text-success font-bold">
                          (Billete de ${s.amount_given.toLocaleString()})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-2xl font-bold text-success">
                    +${s.total.toLocaleString()}
                  </div>
                </div>
                
                {/* Items */}
                <div className="mt-2" style={{ backgroundColor: 'var(--background)', padding: '0.75rem', borderRadius: 'var(--radius-sm)' }}>
                  <p className="text-sm font-bold mb-2 text-muted">Productos vendidos:</p>
                  {s.items && s.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between text-sm mb-1" style={{ color: 'var(--text)' }}>
                      <span>{item.quantity}x {item.product_name} {item.extra_name ? `(+ ${item.extra_name})` : ''}</span>
                      <span className="font-bold">${(item.price * item.quantity).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {sales.length === 0 && <p className="text-center text-muted py-4">No hay ventas registradas en este periodo.</p>}
          </div>
        </>
      )}

      {activeTab === 'turnos' && (
        <>
          <h2 className="text-xl font-bold mb-4">Historial de Cierres de Caja</h2>
          <div className="card flex flex-col gap-4">
            {shifts.map(shift => (
              <div key={shift.id} className="flex flex-col" style={{ paddingBottom: '1.5rem', borderBottom: '1px solid var(--border)' }}>
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <div className="font-bold text-xl">Caja #{shift.id}</div>
                    <div className="text-muted text-sm mt-1">
                      Apertura: {new Date(shift.opened_at).toLocaleString()} por <b>{shift.opened_by || 'Admin'}</b>
                    </div>
                    <div className="text-muted text-sm">
                      Cierre: {new Date(shift.closed_at).toLocaleString()} por <b>{shift.closed_by || 'Admin'}</b>
                    </div>
                  </div>
                  <div className={`px-3 py-1 rounded-full text-white font-bold text-sm ${shift.difference >= 0 ? 'bg-success' : 'bg-danger'}`}>
                    {shift.difference >= 0 ? 'SOBRANTE' : 'FALTANTE'}
                  </div>
                </div>
                
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '1rem', backgroundColor: 'var(--background)', padding: '1rem', borderRadius: 'var(--radius-md)' }}>
                  <div>
                    <span className="text-sm text-muted block">Base Inicial</span>
                    <span className="font-bold text-lg">${(shift.initial_cash || 0).toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-sm text-muted block">Esperado en Caja</span>
                    <span className="font-bold text-lg text-primary">${shift.expected_cash.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-sm text-muted block">Efectivo Real</span>
                    <span className="font-bold text-lg">${shift.actual_cash.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-sm text-muted block">Diferencia</span>
                    <span className={`font-bold text-lg ${shift.difference >= 0 ? 'text-success' : 'text-danger'}`}>
                      ${Math.abs(shift.difference).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            ))}
            {shifts.length === 0 && <p className="text-center text-muted py-4">No hay cierres de caja en este periodo.</p>}
          </div>
        </>
      )}
    </div>
  );
};

export default HistoryPage;
