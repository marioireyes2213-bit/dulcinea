import React, { useState, useEffect } from 'react';
import { CheckCircle2, ChevronLeft, Plus, Minus, Trash2, Banknote, CreditCard, SmartphoneNfc } from 'lucide-react';
import { supabase } from '../supabaseClient';

const WaiterPage = ({ userName }) => {
  const [tables, setTables] = useState([]);
  const [products, setProducts] = useState([]);
  const [extras, setExtras] = useState([]);
  
  const [selectedTable, setSelectedTable] = useState(null);
  const [cart, setCart] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [searchQuery, setSearchQuery] = useState('');
  const [notes, setNotes] = useState('');
  
  const [currentOrderId, setCurrentOrderId] = useState(null);
  const [isPaymentModalOpen, setPaymentModalOpen] = useState(false);
  const [amountGiven, setAmountGiven] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Efectivo');
  
  const [successAnim, setSuccessAnim] = useState(false);
  
  const [isCancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  useEffect(() => {
    let realtimeChannel;
    let retryTimeout;

    const loadInitialData = async () => {
      const { data: t } = await supabase.from('tables').select('*').order('id');
      const { data: p } = await supabase.from('products').select('*');
      const { data: e } = await supabase.from('extras').select('*');
      if (t) setTables(t);
      if (p) setProducts(p);
      if (e) setExtras(e);
    };
    loadInitialData();

    const setupSubscriptions = () => {
      realtimeChannel = supabase.channel('waiter-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tables' }, async () => {
          const { data: t } = await supabase.from('tables').select('*').order('id');
          if (t) setTables(t);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, async () => {
          const { data: t } = await supabase.from('tables').select('*').order('id');
          if (t) setTables(t);
        })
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

  const addToCart = (product, selectedExtras = [], customNotes = '') => {
    let itemPrice = product.price;
    selectedExtras.forEach(ex => itemPrice += ex.price);

    setCart([...cart, { 
      id: Date.now() + Math.random(),
      product, extras: selectedExtras, price: itemPrice, quantity: 1, notes: customNotes
    }]);
    
    setSelectedProduct(null);
    setNotes('');
    if (window.navigator && window.navigator.vibrate) window.navigator.vibrate(50);
  };

  const handleTableSelect = async (t) => {
    setSelectedTable(t);
    setCart([]);
    setCurrentOrderId(null);
    if (t.status === 'occupied' || t.status === 'pending_payment') {
      try {
        const { data: activeOrders } = await supabase
          .from('orders')
          .select('*, order_items(*, products(name), extras(name))')
          .eq('status', 'pending');
          
        if (activeOrders) {
          const tableOrder = activeOrders.find(o => o.table_id === t.id);
          if (tableOrder) {
            setCurrentOrderId(tableOrder.id);
            const loadedCart = (tableOrder.order_items || []).map(item => ({
              id: Date.now() + Math.random(),
              product: { id: item.product_id, name: item.products?.name },
              extras: item.extra_id ? [{ id: item.extra_id, name: item.extras?.name, price: 0 }] : [],
              price: item.price,
              quantity: item.quantity,
              notes: item.notes
            }));
            setCart(loadedCart);
          }
        }
      } catch(e) { console.error(e); }
    }
  };

  const handleRequestBill = async () => {
    if (!currentOrderId) return;
    try {
      const { error } = await supabase.from('tables').update({ status: 'pending_payment' }).eq('id', selectedTable.id);
      if (!error) {
        setSelectedTable(null);
        setCart([]);
        setCurrentOrderId(null);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const updateQuantity = (index, delta) => {
    const newCart = [...cart];
    newCart[index].quantity += delta;
    if (newCart[index].quantity <= 0) newCart.splice(index, 1);
    setCart(newCart);
  };

  const handleSendOrder = async () => {
    if (cart.length === 0 || !selectedTable) return;

    const total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    try {
      await supabase.from('tables').update({ status: 'occupied' }).eq('id', selectedTable.id);
      
      let orderId = currentOrderId;
      
      if (currentOrderId) {
        await supabase.from('orders').update({ total, waiter_name: userName || 'Mesero' }).eq('id', currentOrderId);
        await supabase.from('order_items').delete().eq('order_id', currentOrderId);
      } else {
        const { data: newOrder, error } = await supabase.from('orders').insert({
          table_id: selectedTable.id,
          total,
          waiter_name: userName || 'Mesero'
        }).select().single();
        if (error) throw error;
        orderId = newOrder.id;
      }

      const itemsToInsert = cart.map(item => ({
        order_id: orderId,
        product_id: item.product.id,
        extra_id: item.extras.length > 0 ? item.extras[0].id : null,
        quantity: item.quantity,
        price: item.price,
        notes: item.notes || ''
      }));

      await supabase.from('order_items').insert(itemsToInsert);

      setCart([]);
      setSelectedTable(null);
      setCurrentOrderId(null);
      setSuccessAnim(true);
      setTimeout(() => setSuccessAnim(false), 2000);
    } catch (e) {
      console.error(e);
      alert('Error de red al enviar pedido');
    }
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || !currentOrderId) return;
    const total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    try {
      const { data: activeShift } = await supabase.from('shifts').select('id').eq('status', 'open').limit(1).single();
      const shiftId = activeShift ? activeShift.id : null;

      const { data: newSale, error: saleError } = await supabase.from('sales').insert({
        shift_id: shiftId,
        total,
        payment_method: paymentMethod,
        amount_given: paymentMethod === 'Efectivo' ? Number(amountGiven) : null
      }).select().single();

      if (saleError) throw saleError;

      const itemsToInsert = cart.map(item => ({
        sale_id: newSale.id,
        product_id: item.product.id,
        extra_id: item.extras.length > 0 ? item.extras[0].id : null,
        quantity: item.quantity,
        price: item.price
      }));

      await supabase.from('sale_items').insert(itemsToInsert);

      await supabase.from('orders').update({ status: 'paid' }).eq('id', currentOrderId);
      await supabase.from('tables').update({ status: 'free' }).eq('id', selectedTable.id);

      setCart([]);
      setSelectedTable(null);
      setCurrentOrderId(null);
      setPaymentModalOpen(false);
      setAmountGiven('');
      setSuccessAnim(true);
      setTimeout(() => setSuccessAnim(false), 2000);
    } catch (e) {
      console.error(e);
      alert('Error de red al procesar pago: ' + e.message);
    }
  };

  const currentTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const change = amountGiven ? parseFloat(amountGiven) - currentTotal : 0;

  const handleCancelOrder = async () => {
    if (adminPassword !== 'admin123') {
      alert('Contraseña incorrecta');
      return;
    }
    if (!cancelReason.trim()) {
      alert('Debe ingresar un motivo');
      return;
    }
    try {
      await supabase.from('orders').update({ status: `cancelled|${cancelReason}` }).eq('id', currentOrderId);
      await supabase.from('tables').update({ status: 'free' }).eq('id', selectedTable.id);
      
      setCancelModalOpen(false);
      setCancelReason('');
      setAdminPassword('');
      setSelectedTable(null);
      setCart([]);
      setCurrentOrderId(null);
    } catch (e) {
      console.error(e);
      alert('Error al cancelar pedido');
    }
  };

  if (!selectedTable) {
    return (
      <div className="p-4" style={{ padding: '2rem', maxWidth: '800px', margin: '0 auto' }}>
        <h1 className="text-2xl font-bold mb-6 text-center">Selecciona una Mesa</h1>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '1.5rem' }}>
          {tables.map(t => (
            <button 
              key={t.id} 
              className={`card flex flex-col items-center justify-center p-6`}
              style={{ 
                border: t.status === 'free' ? '2px solid var(--border)' : 'none', 
                cursor: 'pointer', 
                minHeight: '120px',
                backgroundColor: t.status === 'free' ? 'var(--success)' : (t.status === 'occupied' ? 'var(--warning)' : 'var(--danger)'),
                color: 'white'
              }}
              onClick={() => handleTableSelect(t)}
            >
              <span className="text-xl font-bold text-white">{t.name}</span>
              <span className="text-sm mt-2 font-bold text-white opacity-90">
                {t.status === 'free' ? 'Libre' : (t.status === 'occupied' ? 'Comiendo' : 'Cuenta Pedida')}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const categories = ['Todas', ...new Set(products.map(p => p.category))];
  const filteredProducts = products.filter(p => {
    const matchesCategory = selectedCategory === 'Todas' || p.category === selectedCategory;
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="flex w-full h-full" style={{ flex: 1, padding: '1rem', gap: '1rem', flexDirection: 'row' }}>
      <div style={{ flex: 2, display: 'flex', flexDirection: 'column' }}>
        <div className="flex items-center gap-4 mb-4">
          <button className="btn btn-secondary" onClick={() => { setSelectedTable(null); setCart([]); }}>
            <ChevronLeft size={24} /> Mesas
          </button>
          <h2 className="text-2xl font-bold">Pedido: {selectedTable.name}</h2>
        </div>
        
        <div className="flex gap-2 mb-4" style={{ width: '100%', flexWrap: 'wrap', alignItems: 'center' }}>
          <input 
            type="text" 
            className="input flex-1" 
            placeholder="Buscar producto..." 
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{ minWidth: '150px' }}
          />
          {categories.map(c => (
            <button
              key={c}
              className={`btn ${selectedCategory === c ? 'btn-primary' : 'btn-outline'}`}
              style={{ borderRadius: '20px', padding: '0.5rem 1rem' }}
              onClick={() => setSelectedCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="product-grid" style={{ flex: 1 }}>
          {filteredProducts.map(p => (
            <button 
              key={p.id} className="card flex flex-col items-center justify-center"
              style={{ backgroundColor: p.color, border: 'none', cursor: 'pointer', minHeight: '120px' }}
              onClick={() => {
                if (extras.length > 0) {
                  setSelectedProduct(p);
                } else {
                  addToCart(p, [], '');
                }
              }}
            >
              <span className="font-bold text-lg text-center" style={{ color: '#000' }}>{p.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="card flex flex-col" style={{ flex: 1, minWidth: '320px', maxWidth: '400px', padding: 0, height: '100%' }}>
        <div style={{ padding: '1.5rem', borderBottom: '1px solid var(--border)' }}>
          <h2 className="text-xl font-bold">Pedido: {selectedTable.name}</h2>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '1rem' }} className="flex flex-col gap-3">
          {cart.length === 0 ? (
            <div className="text-muted text-center mt-10">Sin productos.</div>
          ) : (
            cart.map((item, idx) => (
              <div key={item.id} className="card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', boxShadow: 'var(--shadow-sm)' }}>
                <div className="font-bold">{item.product.name}</div>
                {item.extras.map((ex, i) => <div key={i} className="text-primary text-sm">+ {ex.name}</div>)}
                {item.notes && <div className="text-muted text-sm italic">Nota: {item.notes}</div>}
                
                <div className="flex justify-between items-center mt-2">
                  <div className="flex items-center gap-3 bg-secondary rounded-full px-2 py-1">
                    <button className="btn btn-secondary p-1 rounded-full" onClick={() => updateQuantity(idx, -1)}>
                      {item.quantity === 1 ? <Trash2 size={16} className="text-danger" /> : <Minus size={16} />}
                    </button>
                    <span className="font-bold w-4 text-center">{item.quantity}</span>
                    <button className="btn btn-secondary p-1 rounded-full" onClick={() => updateQuantity(idx, 1)}>
                      <Plus size={16} />
                    </button>
                  </div>
                  <span className="font-bold">${(item.price * item.quantity).toLocaleString()}</span>
                </div>
              </div>
            ))
          )}
        </div>
        <div style={{ padding: '1.5rem', backgroundColor: 'var(--surface)' }}>
          <div className="flex justify-between items-center mb-4">
            <span className="text-xl font-bold text-muted">Total Mesa:</span>
            <span className="text-3xl font-bold text-primary">${currentTotal.toLocaleString()}</span>
          </div>
          
          <div className="flex flex-col gap-2">
            <button className="btn btn-outline btn-lg w-full" disabled={cart.length === 0} onClick={handleSendOrder}>
              Enviar / Actualizar Pedido
            </button>
            {currentOrderId && selectedTable.status === 'occupied' && (
              <button 
                className="btn btn-secondary btn-lg w-full" 
                style={{ backgroundColor: 'var(--warning)', color: 'white', border: 'none' }} 
                onClick={handleRequestBill}
              >
                Pedir Cuenta
              </button>
            )}
            {currentOrderId && (
              <button 
                className="btn btn-outline btn-lg w-full" 
                style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} 
                onClick={() => setCancelModalOpen(true)}
              >
                Cancelar Pedido
              </button>
            )}
            <button 
              className="btn btn-primary btn-lg w-full" 
              style={{ backgroundColor: 'var(--success)' }} 
              disabled={cart.length === 0 || !currentOrderId} 
              onClick={() => { setPaymentModalOpen(true); }}
            >
              Cobrar Mesa
            </button>
          </div>
        </div>
      </div>

      {/* Payment Modal */}
      {isPaymentModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className="card flex flex-col gap-6" style={{ width: '90%', maxWidth: '500px', padding: '2rem' }}>
            <h2 className="text-2xl font-bold text-center">
              Confirmar Pago ({selectedTable.name})
            </h2>
            
            <div className="flex justify-between items-center bg-secondary p-4 rounded-xl">
              <span className="text-lg font-bold text-muted">Total</span>
              <span className="text-3xl font-bold">${currentTotal.toLocaleString()}</span>
            </div>

            <div>
              <span className="text-sm font-bold text-muted mb-2 block">Método de Pago</span>
              <div className="flex gap-2">
                <button className={`btn flex-1 flex-col py-4 ${paymentMethod === 'Efectivo' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setPaymentMethod('Efectivo')}>
                  <Banknote size={24} /> <span>Efectivo</span>
                </button>
                <button className={`btn flex-1 flex-col py-4 ${paymentMethod === 'Transferencia' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setPaymentMethod('Transferencia')}>
                  <SmartphoneNfc size={24} /> <span>Transf.</span>
                </button>
                <button className={`btn flex-1 flex-col py-4 ${paymentMethod === 'Tarjeta' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setPaymentMethod('Tarjeta')}>
                  <CreditCard size={24} /> <span>Tarjeta</span>
                </button>
              </div>
            </div>

            {paymentMethod === 'Efectivo' && (
              <div>
                <span className="text-sm font-bold text-muted mb-2 block">Recibido</span>
                <input type="number" className="input text-xl font-bold text-center mb-2" style={{ height: '60px' }} value={amountGiven} onChange={e => setAmountGiven(e.target.value)} placeholder="0" />
                <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
                  {[10000, 20000, 50000, 100000].map(amt => (
                    <button key={amt} className="btn btn-secondary" onClick={() => setAmountGiven(amt)}>${amt.toLocaleString()}</button>
                  ))}
                  <button className="btn btn-secondary" onClick={() => setAmountGiven(currentTotal)}>Exacto</button>
                </div>
                
                <div className="flex justify-between items-center p-4 rounded-xl" style={{ backgroundColor: change >= 0 ? 'var(--success)' : 'var(--danger)', color: 'white' }}>
                  <span className="text-lg font-bold">{change >= 0 ? 'Vueltas' : 'Faltan'}</span>
                  <span className="text-3xl font-bold">${Math.abs(change).toLocaleString()}</span>
                </div>
              </div>
            )}
            
            <div className="flex gap-4 mt-2">
              <button className="btn btn-secondary flex-1" onClick={() => setPaymentModalOpen(false)}>Cancelar</button>
              <button className="btn btn-primary flex-1" style={{ backgroundColor: 'var(--success)' }} onClick={handleCheckout} disabled={paymentMethod === 'Efectivo' && change < 0}>
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedProduct && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className="card flex flex-col gap-4" style={{ width: '90%', maxWidth: '400px', padding: '2rem' }}>
            <h2 className="text-2xl font-bold text-center">Configurar Producto</h2>
            <p className="text-muted text-center text-lg">{selectedProduct.name}</p>
            
            <input 
              type="text" 
              className="input mt-2" 
              placeholder="Notas (ej. Sin crema, para llevar...)" 
              value={notes} 
              onChange={e => setNotes(e.target.value)} 
            />

            <div className="flex flex-col gap-2 mt-2">
              <button className="btn btn-secondary w-full" onClick={() => addToCart(selectedProduct, [], notes)}>
                Solo {selectedProduct.name}
              </button>
              <div className="border-t border-border my-2"></div>
              {extras.map(ex => (
                <button key={ex.id} className="btn btn-outline w-full justify-between" onClick={() => addToCart(selectedProduct, [ex], notes)}>
                  <span className="font-bold">+ {ex.name}</span>
                </button>
              ))}
            </div>
            
            <button className="btn btn-secondary mt-4" onClick={() => { setSelectedProduct(null); setNotes(''); }}>Cancelar</button>
          </div>
        </div>
      )}

      {isCancelModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className="card flex flex-col gap-4" style={{ width: '90%', maxWidth: '400px', padding: '2rem' }}>
            <h2 className="text-2xl font-bold text-danger text-center">Cancelar Pedido</h2>
            <p className="text-center text-muted">¿Estás seguro de cancelar el pedido de {selectedTable?.name}?</p>
            
            <input 
              type="text" 
              className="input" 
              placeholder="Motivo de la cancelación" 
              value={cancelReason}
              onChange={e => setCancelReason(e.target.value)}
            />
            
            <input 
              type="password" 
              className="input" 
              placeholder="Clave de administrador" 
              value={adminPassword}
              onChange={e => setAdminPassword(e.target.value)}
            />

            <div className="flex gap-4 mt-4">
              <button className="btn btn-secondary flex-1" onClick={() => setCancelModalOpen(false)}>Atrás</button>
              <button className="btn btn-primary flex-1" style={{ backgroundColor: 'var(--danger)' }} onClick={handleCancelOrder}>Confirmar Cancelación</button>
            </div>
          </div>
        </div>
      )}

      {successAnim && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 200, pointerEvents: 'none' }}>
          <div className="card glass-panel flex flex-col items-center justify-center gap-4" style={{ animation: 'popIn 0.3s ease-out' }}>
            <CheckCircle2 size={80} className="text-success" />
            <h2 className="text-2xl font-bold">¡Pedido Enviado!</h2>
          </div>
        </div>
      )}

      <style>{`
        @keyframes popIn {
          0% { transform: scale(0.5); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
};

export default WaiterPage;
