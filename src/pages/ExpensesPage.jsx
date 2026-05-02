import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';

const ExpensesPage = () => {
  const [expenses, setExpenses] = useState([]);
  const [type, setType] = useState('');
  const [amount, setAmount] = useState('');
  const [filter, setFilter] = useState('day');

  const loadExpenses = async () => {
    const now = new Date();
    let startDate = new Date();
    if (filter === 'day') {
      startDate.setHours(0,0,0,0);
    } else if (filter === 'week') {
      startDate.setDate(now.getDate() - 7);
    } else if (filter === 'month') {
      startDate.setDate(now.getDate() - 30);
    }

    const { data } = await supabase
      .from('expenses')
      .select('*')
      .gte('created_at', startDate.toISOString())
      .order('created_at', { ascending: false });
      
    if (data) setExpenses(data);
  };

  useEffect(() => {
    loadExpenses();
  }, [filter]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!type || !amount) return;
    
    try {
      const { data: activeShift } = await supabase.from('shifts').select('id').eq('status', 'open').limit(1).single();
      const shiftId = activeShift ? activeShift.id : null;

      await supabase.from('expenses').insert({
        shift_id: shiftId,
        type,
        amount: parseFloat(amount)
      });
      
      setType('');
      setAmount('');
      loadExpenses();
    } catch (err) {
      console.error(err);
      alert('Error registrando gasto');
    }
  };

  const total = expenses.reduce((s, x) => s + x.amount, 0);

  return (
    <div style={{ padding: '2rem', maxWidth: '800px', margin: '0 auto' }} className="flex flex-col gap-6">
      <div className="flex justify-between items-center" style={{ flexWrap: 'wrap', gap: '1rem' }}>
        <h1 className="text-2xl font-bold">Gastos</h1>
        <div className="flex gap-2">
          <button className={`btn ${filter === 'day' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFilter('day')}>Hoy</button>
          <button className={`btn ${filter === 'week' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFilter('week')}>Semana</button>
          <button className={`btn ${filter === 'month' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFilter('month')}>Mes</button>
        </div>
      </div>

      <form onSubmit={handleAdd} className="card flex gap-4 items-end" style={{ flexWrap: 'wrap' }}>
        <div className="flex-1" style={{ minWidth: '200px' }}>
          <label className="text-muted font-bold" style={{ display: 'block', marginBottom: '0.5rem' }}>Concepto</label>
          <input className="input" value={type} onChange={e => setType(e.target.value)} placeholder="Ej. Fresas, Luz, Nómina" />
        </div>
        <div className="flex-1" style={{ minWidth: '150px' }}>
          <label className="text-muted font-bold" style={{ display: 'block', marginBottom: '0.5rem' }}>Monto ($)</label>
          <input type="number" className="input" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" />
        </div>
        <button type="submit" className="btn btn-primary" style={{ height: '48px' }}>Registrar Gasto</button>
      </form>

      <div className="card flex flex-col gap-4">
        <div className="flex justify-between items-center mb-4" style={{ paddingBottom: '1rem', borderBottom: '2px solid var(--border)' }}>
          <span className="text-xl font-bold">Total Gastos</span>
          <span className="text-2xl font-bold text-danger">-${total.toLocaleString()}</span>
        </div>
        {expenses.map(ex => (
          <div key={ex.id} className="flex justify-between items-center" style={{ paddingBottom: '0.5rem', borderBottom: '1px solid var(--border)' }}>
            <div>
              <div className="font-bold text-lg">{ex.type}</div>
              <div className="text-muted text-sm">{new Date(ex.created_at).toLocaleString()}</div>
            </div>
            <div className="font-bold text-xl text-danger">-${ex.amount.toLocaleString()}</div>
          </div>
        ))}
        {expenses.length === 0 && <p className="text-center text-muted py-4">No hay gastos registrados en este periodo.</p>}
      </div>
    </div>
  );
};

export default ExpensesPage;
