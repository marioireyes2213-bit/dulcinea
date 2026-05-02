import React from 'react';
import { Outlet } from 'react-router-dom';
import { UtensilsCrossed, LogOut } from 'lucide-react';

const WaiterLayout = ({ onLogout }) => {
  return (
    <div style={{ display: 'flex', height: '100vh', flexDirection: 'column' }}>
      <header className="glass-panel" style={{ padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, zIndex: 40 }}>
        <div className="flex items-center gap-2">
          <UtensilsCrossed size={28} className="text-primary" />
          <span className="font-bold text-xl tracking-tight">Dulcinea (Mesero)</span>
        </div>
        <button onClick={onLogout} className="btn btn-outline" style={{ padding: '0.5rem 1rem' }}>
          <LogOut size={18} /> Salir
        </button>
      </header>
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', width: '100%', overflowY: 'auto', backgroundColor: 'var(--background)' }}>
        <Outlet />
      </main>
    </div>
  );
};
export default WaiterLayout;
