import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import Layout from './components/Layout';
import WaiterLayout from './components/WaiterLayout';
import SalesPage from './pages/SalesPage';
import HistoryPage from './pages/HistoryPage';
import ExpensesPage from './pages/ExpensesPage';
import InventoryPage from './pages/InventoryPage';
import DashboardPage from './pages/DashboardPage';
import LoginPage from './pages/LoginPage';
import WaiterPage from './pages/WaiterPage';

// Ignorar error inofensivo de Recharts que causa pantalla blanca a veces
window.addEventListener('error', e => {
  if (e.message === 'ResizeObserver loop limit exceeded' || e.message === 'ResizeObserver loop completed with undelivered notifications.') {
    e.stopImmediatePropagation();
  }
});

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '2rem', textAlign: 'center' }}>
          <h1 className="text-2xl font-bold text-danger">Algo salió mal.</h1>
          <p className="text-muted mt-2">Por favor, recarga la página o vuelve a intentar.</p>
          <pre style={{ textAlign: 'left', background: '#fef2f2', padding: '1rem', marginTop: '1rem', overflowX: 'auto' }}>
            {this.state.error?.toString()}
          </pre>
          <button className="btn btn-primary mt-4" onClick={() => window.location.reload()}>Recargar Página</button>
        </div>
      );
    }
    return this.props.children; 
  }
}

function App() {
  const [role, setRole] = useState(sessionStorage.getItem('pos_role') || null);
  const [userName, setUserName] = useState(sessionStorage.getItem('pos_name') || null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const handleOffline = () => setIsOffline(true);
    const handleOnline = () => setIsOffline(false);

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const handleSetRole = (newRole, newName) => {
    if (newRole) {
      sessionStorage.setItem('pos_role', newRole);
      sessionStorage.setItem('pos_name', newName);
    } else {
      sessionStorage.removeItem('pos_role');
      sessionStorage.removeItem('pos_name');
    }
    setRole(newRole);
    setUserName(newName);
  };

  if (!role) {
    return <LoginPage onLogin={handleSetRole} />;
  }

  return (
    <>
      {isOffline && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, backgroundColor: 'var(--danger)', color: 'white', padding: '0.5rem', textAlign: 'center', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontWeight: 'bold' }}>
          <WifiOff size={20} />
          <span>Sin conexión a internet. Los cambios no se guardarán hasta que se reconecte. ¡NO RECARGUE LA PÁGINA!</span>
        </div>
      )}
      <ErrorBoundary>
        <BrowserRouter>
          <Routes>
            {role === 'admin' || role === 'cajero' ? (
              <Route path="/" element={<Layout onLogout={() => handleSetRole(null, null)} />}>
                <Route index element={<SalesPage role={role} userName={userName} />} />
                {role === 'admin' && <Route path="history" element={<HistoryPage />} />}
                <Route path="expenses" element={<ExpensesPage />} />
                {role === 'admin' && <Route path="inventory" element={<InventoryPage />} />}
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="*" element={<Navigate to="/" />} />
              </Route>
            ) : (
              <Route path="/" element={<WaiterLayout onLogout={() => handleSetRole(null, null)} />}>
                <Route index element={<WaiterPage userName={userName} />} />
                <Route path="*" element={<Navigate to="/" />} />
              </Route>
            )}
          </Routes>
        </BrowserRouter>
      </ErrorBoundary>
    </>
  );
}

export default App;
