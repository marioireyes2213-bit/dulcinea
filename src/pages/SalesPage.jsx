import React, { useState, useEffect } from 'react';
import { Banknote, CreditCard, SmartphoneNfc, Plus, Minus, Trash2, CheckCircle2, ShoppingCart, ListOrdered } from 'lucide-react';
import { supabase } from '../supabaseClient';

const SalesPage = ({ role, userName }) => {
  const [products, setProducts] = useState([]);
  const [extras, setExtras] = useState([]);
  const [cart, setCart] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  
  const [isPaymentModalOpen, setPaymentModalOpen] = useState(false);
  const [amountGiven, setAmountGiven] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Efectivo');
  const [successAnim, setSuccessAnim] = useState(false);
  
  const [activeOrders, setActiveOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [isOrdersModalOpen, setOrdersModalOpen] = useState(false);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [notes, setNotes] = useState('');
  
  const [receiptData, setReceiptData] = useState(null);
  const [isReceiptModalOpen, setReceiptModalOpen] = useState(false);
  
  const [isCancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [orderToCancel, setOrderToCancel] = useState(null);

  const fetchActiveOrders = async () => {
    const { data: ordersData } = await supabase
      .from('orders')
      .select('*, tables(name, status), order_items(*, products(name), extras(name))')
      .eq('status', 'pending')
      .order('created_at', { ascending: true });
    
    if (ordersData) {
      const formattedOrders = ordersData.map(o => ({
        ...o,
        table_name: o.tables?.name,
        table_status: o.tables?.status,
        items: (o.order_items || []).map(oi => ({
          ...oi,
          product_name: oi.products?.name,
          extra_name: oi.extras?.name
        }))
      }));
      setActiveOrders(formattedOrders);
    }
  };

  useEffect(() => {
    let realtimeChannel;
    let retryTimeout;

    const loadInitialData = async () => {
      const { data: p } = await supabase.from('products').select('*');
      const { data: e } = await supabase.from('extras').select('*');
      if (p) setProducts(p);
      if (e) setExtras(e);
      fetchActiveOrders();
    };
    loadInitialData();

    const setupSubscriptions = () => {
      realtimeChannel = supabase.channel('sales-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, fetchActiveOrders)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tables' }, fetchActiveOrders)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, () => {
          // Si otra caja o dispositivo hace una venta, podríamos actualizar cosas aquí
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

  const addToCart = (product, selectedExtras = [], qty = 1) => {
    let itemPrice = product.price;
    selectedExtras.forEach(ex => itemPrice += ex.price);

    const existingIdx = cart.findIndex(c => 
      c.product.id === product.id && 
      JSON.stringify(c.extras) === JSON.stringify(selectedExtras)
    );

    if (existingIdx >= 0) {
      const newCart = [...cart];
      newCart[existingIdx].quantity += qty;
      if (newCart[existingIdx].quantity <= 0) newCart.splice(existingIdx, 1);
      setCart(newCart);
    } else if (qty > 0) {
      setCart([...cart, { 
        id: Date.now() + Math.random(),
        product, extras: selectedExtras, price: itemPrice, quantity: qty, notes: notes
      }]);
    }
    setSelectedProduct(null);
    setNotes('');
    
    // Provide haptic feedback if available
    if (window.navigator && window.navigator.vibrate) {
      window.navigator.vibrate(50);
    }
  };

  const updateQuantity = (index, delta) => {
    const newCart = [...cart];
    newCart[index].quantity += delta;
    if (newCart[index].quantity <= 0) newCart.splice(index, 1);
    setCart(newCart);
  };

  const handleProductClick = (product) => {
    if (product.category === 'Postres' && extras.length > 0) {
      setSelectedProduct(product);
    } else {
      addToCart(product, [], 1);
    }
  };

  const total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  
  const isChargingOrder = !!selectedOrder;
  const currentTotal = isChargingOrder ? selectedOrder.total : total;
  const change = amountGiven ? parseFloat(amountGiven) - currentTotal : 0;

  const handleCheckout = async () => {
    if (!isChargingOrder && cart.length === 0) return;

    try {
      const { data: activeShift } = await supabase.from('shifts').select('id').eq('status', 'open').limit(1).single();
      const shiftId = activeShift ? activeShift.id : null;

      const { data: newSale, error: saleError } = await supabase.from('sales').insert({
        shift_id: shiftId,
        total: currentTotal,
        payment_method: paymentMethod,
        amount_given: paymentMethod === 'Efectivo' ? Number(amountGiven) : null
      }).select().single();

      if (saleError) throw saleError;

      const saleItemsToInsert = (isChargingOrder ? selectedOrder.items : cart.map(item => ({
        product_id: item.product.id,
        extra_id: item.extras.length > 0 ? item.extras[0].id : null,
        quantity: item.quantity,
        price: item.price,
        notes: item.notes
      }))).map(item => ({
        sale_id: newSale.id,
        product_id: item.product_id,
        extra_id: item.extra_id,
        quantity: item.quantity,
        price: item.price,
        notes: item.notes || null
      }));

      const { error: itemsError } = await supabase.from('sale_items').insert(saleItemsToInsert);
      if (itemsError) throw itemsError;

      if (isChargingOrder) {
        await supabase.from('orders').update({ status: 'paid' }).eq('id', selectedOrder.id);
        await supabase.from('tables').update({ status: 'free' }).eq('id', selectedOrder.table_id);
      }

      setReceiptData({
        saleId: newSale.id,
        date: new Date().toLocaleString(),
        items: isChargingOrder ? selectedOrder.items : cart,
        paymentMethod,
        total: currentTotal,
        isChargingOrder
      });

      setCart([]);
      setSelectedOrder(null);
      setPaymentModalOpen(false);
      setAmountGiven('');
      setReceiptModalOpen(true);
      fetchActiveOrders();
    } catch (e) {
      console.error(e);
      alert('Error de red al procesar pago: ' + e.message);
    }
  };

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
      await supabase.from('orders').update({ status: `cancelled|${cancelReason}` }).eq('id', orderToCancel.id);
      await supabase.from('tables').update({ status: 'free' }).eq('id', orderToCancel.table_id);
      
      setCancelModalOpen(false);
      setOrderToCancel(null);
      setCancelReason('');
      setAdminPassword('');
      fetchActiveOrders();
    } catch (e) {
      console.error(e);
      alert('Error al cancelar pedido');
    }
  };

  const categories = ['Todas', ...new Set(products.map(p => p.category))];
  const filteredProducts = products.filter(p => {
    const matchesCategory = selectedCategory === 'Todas' || p.category === selectedCategory;
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="flex w-full h-full" style={{ flex: 1, padding: '0.5rem', gap: '0.5rem', flexDirection: 'row', position: 'relative' }}>
      
      {/* Products Grid */}
      <div style={{ flex: 2, display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div className="flex gap-2 mb-2" style={{ width: '100%', alignItems: 'center' }}>
          <input 
            type="text" 
            className="input" 
            placeholder="Buscar..." 
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{ width: '180px', height: '50px', fontSize: '1rem' }}
          />
          <div className="category-container flex-1">
            {categories.slice(0, 5).map(c => (
              <button
                key={c}
                className={`btn category-btn ${selectedCategory === c ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setSelectedCategory(c)}
              >
                {c}
              </button>
            ))}
            {categories.length > 5 && (
              <select 
                className="input" 
                style={{ width: 'auto', height: '50px', fontSize: '1.125rem', fontWeight: 700, borderColor: categories.slice(5).includes(selectedCategory) ? 'var(--primary)' : 'var(--border)' }}
                value={categories.slice(5).includes(selectedCategory) ? selectedCategory : ''}
                onChange={e => {
                  if (e.target.value) setSelectedCategory(e.target.value);
                }}
              >
                <option value="" disabled>Más...</option>
                {categories.slice(5).map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="product-grid" style={{ flex: 1 }}>
          {filteredProducts.map(p => {
          // Find how many of this product are in cart overall
          const qtyInCart = cart.filter(c => c.product.id === p.id).reduce((sum, c) => sum + c.quantity, 0);
          
          return (
            <button 
              key={p.id} 
              className="card flex flex-col items-center justify-center relative"
              style={{ backgroundColor: p.color, border: 'none', cursor: 'pointer', minHeight: '120px', padding: '0.75rem' }}
              onClick={() => handleProductClick(p)}
            >
              {qtyInCart > 0 && (
                <div style={{ position: 'absolute', top: '-10px', right: '-10px', backgroundColor: 'var(--primary)', color: 'white', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '1.25rem', boxShadow: 'var(--shadow)' }}>
                  {qtyInCart}
                </div>
              )}
              <span className="font-bold text-xl text-center" style={{ color: '#000', lineHeight: 1.2 }}>{p.name}</span>
              <span style={{ color: '#000', marginTop: '0.5rem', fontWeight: '800', fontSize: '1.5rem' }}>${p.price.toLocaleString()}</span>
            </button>
          )
        })}
        </div>
      </div>

      {/* Cart Sidebar */}
      <div className="card flex flex-col" style={{ flex: 1, minWidth: '350px', maxWidth: '400px', height: '100%', padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '1rem', borderBottom: '1px solid var(--border)', backgroundColor: 'var(--surface)', zIndex: 10 }}>
          <h2 className="text-xl font-bold">Cuenta Actual</h2>
        </div>
        
        <div style={{ flex: 1, overflowY: 'auto', padding: '0.5rem', backgroundColor: 'var(--background)' }} className="flex flex-col gap-2">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full opacity-50">
              <ShoppingCart size={48} className="mb-4 text-muted" />
              <p className="text-muted font-bold text-lg">La orden está vacía</p>
            </div>
          ) : (
            cart.map((item, idx) => (
              <div key={item.id} className="card" style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-bold text-lg leading-tight">{item.product.name}</div>
                    {item.extras.map((ex, i) => <div key={i} className="text-primary font-semibold text-sm">+ {ex.name} (${ex.price.toLocaleString()})</div>)}
                    {item.notes && <div className="text-muted text-sm italic">Nota: {item.notes}</div>}
                  </div>
                  <span className="font-bold text-lg">${(item.price * item.quantity).toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center mt-3">
                  <div className="flex items-center gap-2 bg-secondary rounded-full p-1">
                    <button className="btn btn-secondary touch-btn" style={{ borderRadius: '50%' }} onClick={() => updateQuantity(idx, -1)}>
                      {item.quantity === 1 ? <Trash2 size={24} className="text-danger" /> : <Minus size={24} />}
                    </button>
                    <span className="font-bold text-xl w-8 text-center">{item.quantity}</span>
                    <button className="btn btn-secondary touch-btn" style={{ borderRadius: '50%' }} onClick={() => updateQuantity(idx, 1)}>
                      <Plus size={24} />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div style={{ padding: '1rem', backgroundColor: 'var(--surface)', borderTop: '1px solid var(--border)' }}>
          <button 
            className="btn btn-outline w-full mb-2" 
            onClick={() => setOrdersModalOpen(true)}
            style={{ position: 'relative' }}
          >
            <ListOrdered size={20} /> Ver Pedidos de Mesas
            {activeOrders.length > 0 && (
              <span style={{ position: 'absolute', top: -8, right: -8, background: 'var(--danger)', color: 'white', borderRadius: '50%', width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 'bold' }}>
                {activeOrders.length}
              </span>
            )}
          </button>
          
          <div className="flex justify-between items-center mb-4">
            <span className="text-2xl font-bold text-muted">Total a cobrar:</span>
            <span className="text-5xl font-bold text-primary tracking-tight">${total.toLocaleString()}</span>
          </div>
          <button 
            className="btn btn-primary btn-lg w-full" 
            disabled={cart.length === 0}
            onClick={() => { setSelectedOrder(null); setPaymentModalOpen(true); }}
            style={{ height: '80px', fontSize: '1.5rem', backgroundColor: 'var(--success)' }}
          >
            Procesar Pago (Mostrador)
          </button>
        </div>
      </div>

      {/* Payment Modal */}
      {isPaymentModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className="card flex flex-col gap-6" style={{ width: '90%', maxWidth: '500px', padding: '2rem' }}>
            <h2 className="text-2xl font-bold text-center">
              Confirmar Pago {selectedOrder ? `(${selectedOrder.table_name})` : ''}
            </h2>
            
            <div className="flex flex-col gap-2 bg-secondary p-4 rounded-xl">
              <div className="flex justify-between items-center">
                <span className="text-md font-bold text-muted">Subtotal</span>
                <span className="text-xl font-bold text-muted">${currentTotal.toLocaleString()}</span>
              </div>
              <div className="border-t border-border"></div>
              <div style={{ maxHeight: '150px', overflowY: 'auto' }}>
                <span className="text-sm font-bold text-muted mb-2 block">Productos</span>
                {isChargingOrder ? selectedOrder.items.map((item, i) => (
                  <div key={i} className="flex justify-between text-sm">
                    <span>{item.quantity}x {item.product_name} {item.extra_name ? `(+${item.extra_name})` : ''}</span>
                    <span>${(item.price * item.quantity).toLocaleString()}</span>
                  </div>
                )) : cart.map((item, i) => (
                  <div key={i} className="flex justify-between text-sm">
                    <span>{item.quantity}x {item.product.name} {item.extras.length > 0 ? `(+${item.extras[0].name})` : ''}</span>
                    <span>${(item.price * item.quantity).toLocaleString()}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-border"></div>
              <div className="flex justify-between items-center">
                <span className="text-lg font-bold">Total a Cobrar</span>
                <span className="text-3xl font-bold text-primary">${currentTotal.toLocaleString()}</span>
              </div>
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

      {/* Extras Modal */}
      {selectedProduct && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className="card flex flex-col gap-4" style={{ width: '90%', maxWidth: '400px', padding: '2rem' }}>
            <h2 className="text-2xl font-bold text-center">Agregar Extras</h2>
            <p className="text-muted text-center text-lg">{selectedProduct.name}</p>
            
            <div className="flex flex-col gap-3 mt-4">
              <input 
                type="text" 
                className="input" 
                placeholder="Notas (ej. Sin crema, para llevar...)" 
                value={notes} 
                onChange={e => setNotes(e.target.value)} 
              />
              <button className="btn btn-secondary w-full" style={{ padding: '1rem', fontSize: '1.125rem' }} onClick={() => addToCart(selectedProduct, [])}>
                Continuar Sin Extras
              </button>
              <div className="border-t border-border my-2"></div>
              {extras.map(ex => (
                <button key={ex.id} className="btn w-full justify-between" style={{ padding: '1rem', border: '2px solid var(--border)', background: '#fff', fontSize: '1.125rem' }} onClick={() => addToCart(selectedProduct, [ex])}>
                  <span className="font-bold">{ex.name}</span>
                  <span className="font-bold text-success">+${ex.price.toLocaleString()}</span>
                </button>
              ))}
            </div>
            
            <button className="btn btn-outline mt-4" onClick={() => setSelectedProduct(null)}>Cancelar</button>
          </div>
        </div>
      )}

      {/* Active Orders Modal */}
      {isOrdersModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className="card flex flex-col gap-4" style={{ width: '90%', maxWidth: '600px', maxHeight: '80vh', padding: '2rem', display: 'flex', flexDirection: 'column' }}>
            <div className="flex justify-between items-center border-b border-border pb-4">
              <h2 className="text-2xl font-bold">Pedidos de Mesas Activos</h2>
              <button className="btn btn-secondary" onClick={() => setOrdersModalOpen(false)}>Cerrar</button>
            </div>
            
            <div style={{ overflowY: 'auto', flex: 1 }} className="flex flex-col gap-4">
              {activeOrders.length === 0 ? (
                <p className="text-muted text-center py-8">No hay pedidos pendientes.</p>
              ) : (
                activeOrders.map(order => (
                  <div key={order.id} className="card flex justify-between items-center" style={{ padding: '1rem', borderLeft: order.table_status === 'pending_payment' ? '6px solid var(--danger)' : '6px solid var(--warning)', backgroundColor: 'var(--surface)', boxShadow: 'var(--shadow-sm)' }}>
                    <div>
                      <div className="font-bold text-xl">{order.table_name}</div>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-muted text-sm">Atendido por {order.waiter_name} • {new Date(order.created_at).toLocaleTimeString()}</span>
                        {order.table_status === 'pending_payment' && <span className="badge" style={{ backgroundColor: 'var(--danger)', color: 'white', padding: '0.1rem 0.4rem', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 'bold' }}>PIDIÓ CUENTA</span>}
                      </div>
                      <div className="flex flex-col gap-1">
                        {order.items.map((item, i) => (
                          <div key={i} className="text-sm">
                            <b>{item.quantity}x</b> {item.product_name} {item.extra_name ? `(+${item.extra_name})` : ''}
                            {item.notes && <span className="text-danger italic"> (Nota: {item.notes})</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <span className="text-2xl font-bold text-primary">${order.total.toLocaleString()}</span>
                      <div className="flex gap-2 mt-2">
                        {(role === 'admin' || role === 'cajero') && (
                          <button 
                            className="btn btn-secondary"
                            onClick={() => {
                              setOrderToCancel(order);
                              setCancelModalOpen(true);
                            }}
                          >
                            Cancelar
                          </button>
                        )}
                        <button 
                          className="btn btn-primary"
                          onClick={() => {
                            setSelectedOrder(order);
                            setOrdersModalOpen(false);
                            setPaymentModalOpen(true);
                          }}
                        >
                          Cobrar Mesa
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {isCancelModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className="card flex flex-col gap-4" style={{ width: '90%', maxWidth: '400px', padding: '2rem' }}>
            <h2 className="text-2xl font-bold text-danger text-center">Cancelar Pedido</h2>
            <p className="text-center text-muted">¿Estás seguro de cancelar el pedido de {orderToCancel?.table_name}?</p>
            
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

      {isReceiptModalOpen && receiptData && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className="card flex flex-col gap-4" style={{ width: '90%', maxWidth: '400px', padding: '2rem', backgroundColor: '#fff', color: '#000' }}>
            <div id="receipt-content" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontFamily: 'monospace' }}>
              <h2 className="text-2xl font-bold text-center mb-2">Heladería Dulcinea</h2>
              <p className="text-center">Recibo de Venta #{receiptData.saleId}</p>
              <p className="text-center mb-4">{receiptData.date}</p>
              <div className="border-t border-dashed border-gray-400 my-2"></div>
              {receiptData.items.map((item, i) => {
                const name = receiptData.isChargingOrder ? item.product_name : item.product.name;
                const extra = receiptData.isChargingOrder ? item.extra_name : (item.extras?.length > 0 ? item.extras[0].name : null);
                return (
                  <div key={i} className="flex justify-between">
                    <span>{item.quantity}x {name} {extra ? `(+${extra})` : ''}</span>
                    <span>${(item.price * item.quantity).toLocaleString()}</span>
                  </div>
                );
              })}
              <div className="border-t border-dashed border-gray-400 my-2"></div>
              <div className="flex justify-between font-bold text-lg">
                <span>TOTAL</span>
                <span>${receiptData.total.toLocaleString()}</span>
              </div>
              <p className="text-sm mt-2">Método de pago: {receiptData.paymentMethod}</p>
              <p className="text-center mt-6 text-sm italic">¡Gracias por su compra!</p>
            </div>
            <div className="flex gap-4 mt-6 no-print">
              <button className="btn btn-secondary flex-1" onClick={() => setReceiptModalOpen(false)}>Cerrar</button>
              <button className="btn btn-primary flex-1" onClick={() => {
                const win = window.open('', '', 'width=400,height=600');
                win.document.write('<html><head><title>Recibo</title><style>body{font-family:monospace;padding:20px;}</style></head><body>');
                win.document.write(document.getElementById('receipt-content').innerHTML);
                win.document.write('</body></html>');
                win.document.close();
                win.print();
              }}>Imprimir</button>
            </div>
          </div>
        </div>
      )}

      {/* Success Animation Overlay */}
      {successAnim && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 200, pointerEvents: 'none' }}>
          <div className="card glass-panel flex flex-col items-center justify-center gap-4" style={{ animation: 'popIn 0.3s ease-out' }}>
            <CheckCircle2 size={80} className="text-success" />
            <h2 className="text-2xl font-bold">¡Cobro Exitoso!</h2>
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

export default SalesPage;
