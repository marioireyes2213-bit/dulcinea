import React, { useState, useEffect } from 'react';
import { Outlet, NavLink } from 'react-router-dom';
import { ShoppingCart, History, TrendingDown, Package, LayoutDashboard, Store, LogOut } from 'lucide-react';
import { supabase } from '../supabaseClient';

const Layout = ({ onLogout }) => {
  const [activeShift, setActiveShift] = useState(null);
  const [isShiftModalOpen, setShiftModalOpen] = useState(false);
  const [initialCash, setInitialCash] = useState('');

  const checkShift = async () => {
    try {
      const { data: shift } = await supabase.from('shifts').select('*').eq('status', 'open').limit(1).single();
      setActiveShift(shift || null);
    } catch (e) {
      console.error(e);
      setActiveShift(null);
    }
  };

  useEffect(() => {
    checkShift();
    
    // Subscribe to shifts changes
    const shiftsSub = supabase.channel('layout-shifts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shifts' }, checkShift)
      .subscribe();

    return () => { supabase.removeChannel(shiftsSub); };
  }, []);

  const handleToggleShift = async () => {
    if (activeShift) {
      alert('Para cerrar la caja con control de efectivo, ve a la pestaña "Resumen" y usa el botón rojo "Cerrar Caja".');
    } else {
      setShiftModalOpen(true);
    }
  };

  const confirmOpenShift = async (e) => {
    e.preventDefault();
    const userName = sessionStorage.getItem('pos_name') || 'Usuario Desconocido';
    await supabase.from('shifts').insert({ 
      status: 'open',
      initial_cash: parseFloat(initialCash) || 0,
      opened_by: userName
    });
    setShiftModalOpen(false);
    setInitialCash('');
    checkShift();
  };

  const navItems = [
    { to: '/', icon: <ShoppingCart size={24} />, label: 'Caja' },
    { to: '/history', icon: <History size={24} />, label: 'Historial' },
    { to: '/expenses', icon: <TrendingDown size={24} />, label: 'Gastos' },
    { to: '/inventory', icon: <Package size={24} />, label: 'Inventario' },
    { to: '/dashboard', icon: <LayoutDashboard size={24} />, label: 'Resumen' },
  ];

  return (
    <div style={{ display: 'flex', height: '100vh', flexDirection: 'column' }}>
      
      {/* Top Header for Shift Management */}
      <header className="glass-panel" style={{ padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, zIndex: 40 }}>
        <div className="flex items-center gap-2">
          <Store size={28} className="text-primary" />
          <span className="font-bold text-xl tracking-tight">Dulcinea POS</span>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2" style={{ display: window.innerWidth < 600 ? 'none' : 'flex' }}>
            <div style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: activeShift ? 'var(--success)' : 'var(--danger)' }} />
            <span className="font-bold text-sm">{activeShift ? 'Caja Abierta' : 'Caja Cerrada'}</span>
          </div>
          <button 
            onClick={handleToggleShift}
            className={`btn ${activeShift ? 'btn-outline' : 'btn-primary'}`}
            style={{ padding: '0.5rem 1rem', fontSize: '0.875rem' }}
          >
            {activeShift ? 'Cerrar Caja' : 'Abrir Caja'}
          </button>
          {onLogout && (
            <button onClick={onLogout} className="btn btn-outline" style={{ padding: '0.5rem 1rem', border: 'none', color: 'var(--danger)' }}>
              <LogOut size={18} />
            </button>
          )}
        </div>
      </header>

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', width: '100%', overflowY: 'auto', paddingBottom: '80px', backgroundColor: 'var(--background)' }}>
        {!activeShift && window.location.pathname === '/' ? (
          <div className="flex flex-col items-center justify-center h-full gap-4 p-4 text-center" style={{ flex: 1 }}>
            <Store size={64} className="text-muted" style={{ opacity: 0.5 }} />
            <h2 className="text-2xl font-bold">La caja está cerrada</h2>
            <p className="text-muted max-w-sm">Debes abrir un nuevo turno de caja para poder comenzar a registrar ventas.</p>
            <button className="btn btn-primary btn-lg mt-4" onClick={handleToggleShift}>Abrir Caja Ahora</button>
          </div>
        ) : (
          <Outlet />
        )}
      </main>

      {/* Bottom Navigation */}
      <nav style={{
        position: 'fixed', bottom: 0, width: '100%', backgroundColor: 'var(--surface)',
        borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-around',
        padding: '1rem 0', zIndex: 50, boxShadow: '0 -4px 12px rgba(0,0,0,0.05)',
        paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))'
      }}>
        {navItems.map((item) => (
          <NavLink
            key={item.to} to={item.to}
            style={({ isActive }) => ({
              display: 'flex', flexDirection: 'column', alignItems: 'center', textDecoration: 'none',
              color: isActive ? 'var(--primary)' : 'var(--text-muted)',
              fontWeight: isActive ? '700' : '500', gap: '6px',
              transition: 'color 0.2s', flex: 1
            })}
          >
            {React.cloneElement(item.icon, { size: 32 })}
            <span style={{ fontSize: '0.875rem' }}>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Modal de Apertura de Caja */}
      {isShiftModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <form className="card flex flex-col gap-4" style={{ width: '90%', maxWidth: '400px', padding: '2rem' }} onSubmit={confirmOpenShift}>
            <h2 className="text-2xl font-bold text-center">Abrir Turno de Caja</h2>
            <p className="text-muted text-center mb-2">Ingresa el efectivo base (sencillo) con el que inicia la caja.</p>
            
            <div>
              <label className="text-muted font-bold text-sm mb-2 block">Monto Inicial en Efectivo ($)</label>
              <input 
                type="number" 
                required 
                className="input text-xl font-bold text-center" 
                style={{ height: '60px' }} 
                value={initialCash} 
                onChange={e => setInitialCash(e.target.value)} 
                placeholder="0" 
                autoFocus 
              />
            </div>

            <div className="flex gap-4 mt-4">
              <button type="button" className="btn btn-secondary flex-1" onClick={() => setShiftModalOpen(false)}>Cancelar</button>
              <button type="submit" className="btn btn-primary flex-1" style={{ backgroundColor: 'var(--success)' }}>Abrir Caja</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default Layout;
