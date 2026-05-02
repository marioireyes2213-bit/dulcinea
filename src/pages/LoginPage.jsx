import React, { useState } from 'react';
import { Store, UserCircle2, ShieldAlert } from 'lucide-react';
import { supabase } from '../supabaseClient';

const LoginPage = ({ onLogin }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!pin) return;
    setLoading(true);
    
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('pin', pin)
        .single();
        
      if (error || !data) {
        setError('PIN Incorrecto');
        setPin('');
      } else {
        onLogin(data.role, data.name);
      }
    } catch (err) {
      setError('Error de conexión');
    }
    setLoading(false);
  };

  return (
    <div className="flex flex-col items-center justify-center h-screen w-full" style={{ backgroundColor: 'var(--background)' }}>
      <div className="card flex flex-col gap-6 items-center" style={{ width: '90%', maxWidth: '400px', padding: '3rem 2rem' }}>
        <Store size={64} className="text-primary mb-2" />
        <h1 className="text-3xl font-bold text-center">Dulcinea POS</h1>
        
        <form onSubmit={handleLogin} className="flex flex-col gap-4 w-full mt-4">
          <p className="text-center font-bold text-muted">Ingresa tu PIN de Acceso</p>
          <input 
            type="password" 
            className="input text-center text-4xl tracking-widest font-bold" 
            style={{ height: '70px', letterSpacing: '0.3em' }}
            value={pin}
            onChange={e => { setPin(e.target.value); setError(''); }}
            autoFocus
            maxLength={4}
            placeholder="****"
            disabled={loading}
          />
          {error && <p className="text-danger text-center font-bold">{error}</p>}
          
          <button type="submit" className="btn btn-primary w-full mt-2" style={{ height: '60px', fontSize: '1.25rem' }} disabled={loading}>
            {loading ? 'Verificando...' : 'Acceder'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default LoginPage;
