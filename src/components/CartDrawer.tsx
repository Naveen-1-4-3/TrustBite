import { useState } from 'react';
import { Minus, Plus, ShieldCheck, ShoppingBag, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { OrderRecord } from '../types';

export function CartDrawer({ onOrderPlaced }: { onOrderPlaced: (code: string) => void }) {
  const {
    lang,
    t,
    cart,
    cartOpen,
    setCartOpen,
    updateCartQty,
    clearCart,
    user,
    apiFetch,
    setActiveTrackedCode,
  } = useApp();

  const [orderType, setOrderType] = useState<'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'>('DINE_IN');
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [destination, setDestination] = useState('Table 3');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!cartOpen) return null;

  const effectiveName = customerName || user?.name || '';
  const effectivePhone = customerPhone || user?.phone || '';

  const subtotal = Math.round(
    cart.reduce((s, item) => s + item.dish.base_price * item.quantity, 0) * 100
  ) / 100;
  const gstAmount = Math.round(
    cart.reduce(
      (s, item) => s + item.dish.base_price * item.quantity * (item.dish.gst_percent / 100),
      0
    ) * 100
  ) / 100;
  const packagingFee =
    orderType === 'DINE_IN'
      ? 0
      : Math.round(
          cart.reduce((s, item) => s + item.dish.packaging_charge * item.quantity, 0) * 100
        ) / 100;
  const totalPayable = Math.round((subtotal + gstAmount + packagingFee) * 100) / 100;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (cart.length === 0) return;

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: effectiveName,
          customer_phone: effectivePhone,
          order_type: orderType,
          table_or_address: destination,
          payment_method: orderType === 'DINE_IN' ? 'UPI / Pay at Counter' : 'UPI Online',
          notes,
          items: cart.map((c) => ({ dish_id: c.dish.id, quantity: c.quantity })),
        }),
      });
      const data = (await res.json()) as { order?: OrderRecord; error?: string };
      if (!res.ok || !data.order) {
        setErrorMsg(data.error || 'Could not place order.');
        return;
      }
      clearCart();
      setActiveTrackedCode(data.order.order_code);
      setCartOpen(false);
      onOrderPlaced(data.order.order_code);
    } catch {
      setErrorMsg('Network error placing order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-md h-full bg-white dark:bg-[#171A21] border-l border-stone-200 dark:border-stone-800 flex flex-col">
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-orange-700 dark:text-orange-400" />
            <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
              {t('cartTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label="Close Cart"
            className="p-2 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {cart.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm text-stone-500 dark:text-stone-400">{t('emptyCart')}</p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-stone-200 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                {cart.map(({ dish, quantity }) => (
                  <div
                    key={dish.id}
                    className="p-3.5 bg-white dark:bg-[#171A21] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {lang === 'hi' ? dish.name_hi : dish.name_en}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
                        ₹{dish.base_price} × {quantity} = ₹{(dish.base_price * quantity).toFixed(2)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(dish.id, quantity - 1)}
                        aria-label="Decrease quantity"
                        className="w-7 h-7 rounded-md border border-stone-200 dark:border-stone-700 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                      >
                        {quantity === 1 ? (
                          <Trash2 className="w-3.5 h-3.5 text-red-600" />
                        ) : (
                          <Minus className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(dish.id, quantity + 1)}
                        aria-label="Increase quantity"
                        className="w-7 h-7 rounded-md border border-stone-200 dark:border-stone-700 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form id="checkout-form" onSubmit={handleCheckout} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                    {t('orderType')}
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-stone-100 dark:bg-stone-900">
                    {(['DINE_IN', 'TAKEAWAY', 'DELIVERY'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setOrderType(mode);
                          if (mode === 'DINE_IN') setDestination('Table 3');
                          if (mode === 'TAKEAWAY') setDestination('Pickup Counter');
                          if (mode === 'DELIVERY') setDestination('');
                        }}
                        className={`py-1.5 px-2 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                          orderType === mode
                            ? 'bg-white dark:bg-[#171A21] text-stone-900 dark:text-stone-100 shadow-xs'
                            : 'text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        {mode === 'DINE_IN'
                          ? t('dineIn')
                          : mode === 'TAKEAWAY'
                          ? t('takeaway')
                          : t('delivery')}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    {t('customerName')}
                  </label>
                  <input
                    required
                    type="text"
                    value={effectiveName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Aarav Mehta"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    {t('customerPhone')}
                  </label>
                  <input
                    required
                    type="tel"
                    value={effectivePhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="e.g. 98290-12345"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    {t('tableOrAddress')}
                  </label>
                  <input
                    required
                    type="text"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder={orderType === 'DINE_IN' ? 'Table 3' : 'House / Street Address'}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    {t('cookingNotes')}
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Less oil, medium spice..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
                  />
                </div>

                {errorMsg && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">{errorMsg}</p>
                )}
              </form>
            </>
          )}
        </div>

        {cart.length > 0 && (
          <div className="p-5 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/70 space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-600 dark:text-stone-300">
                <span>{t('subtotal')}</span>
                <span className="font-mono tabular-nums">₹{subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-stone-600 dark:text-stone-300">
                <span>{t('gstLabel')}</span>
                <span className="font-mono tabular-nums">₹{gstAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-stone-600 dark:text-stone-300">
                <span>{t('packagingFee')}</span>
                <span className="font-mono tabular-nums">₹{packagingFee.toFixed(2)}</span>
              </div>
              <div className="pt-2 border-t border-stone-200 dark:border-stone-800 flex justify-between text-sm font-bold text-stone-900 dark:text-stone-100">
                <span>{t('payableTotal')}</span>
                <span className="font-mono tabular-nums">₹{totalPayable.toFixed(2)}</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('noHiddenFees')}</span>
            </div>

            <button
              type="submit"
              form="checkout-form"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              {submitting ? 'Submitting...' : `${t('placeOrder')} · ₹${totalPayable.toFixed(2)}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
