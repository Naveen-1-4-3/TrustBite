import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, PackageCheck, Search, UtensilsCrossed, XCircle } from 'lucide-react';
import type { OrderRecord, OrderStatus } from '../types';
import { useApp } from '../context/AppContext';

const ORDER_STEPS: OrderStatus[] = ['PLACED', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED'];

export function OrderTrackerSection() {
  const {
    lang,
    t,
    activeTrackedCode,
    setActiveTrackedCode,
    lastWsEvent,
    wsConnected,
    user,
    apiFetch,
  } = useApp();

  const [inputCode, setInputCode] = useState(activeTrackedCode);
  const [trackedOrder, setTrackedOrder] = useState<OrderRecord | null>(null);
  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  const loadOrder = useCallback(
    async (code: string) => {
      const clean = code.trim().toUpperCase();
      if (!clean) return;
      setErrorMsg('');
      const res = await apiFetch(`/api/orders/track/${encodeURIComponent(clean)}`);
      const data = (await res.json()) as { order?: OrderRecord; error?: string };
      if (!res.ok || !data.order) {
        setErrorMsg(data.error || 'Order not found.');
        setTrackedOrder(null);
        return;
      }
      setTrackedOrder(data.order);
    },
    [apiFetch]
  );

  const loadMyOrders = useCallback(async () => {
    if (!user || user.role !== 'CUSTOMER') {
      setMyOrders([]);
      return;
    }
    const res = await apiFetch('/api/orders/my');
    if (res.ok) {
      const data = (await res.json()) as { orders: OrderRecord[] };
      setMyOrders(data.orders);
    }
  }, [user, apiFetch]);

  useEffect(() => {
    setInputCode(activeTrackedCode);
    void loadOrder(activeTrackedCode);
  }, [activeTrackedCode, loadOrder]);

  useEffect(() => {
    void loadMyOrders();
  }, [loadMyOrders]);

  // Live WebSocket instant sync without page refresh!
  useEffect(() => {
    if (!lastWsEvent) return;
    if (lastWsEvent.type === 'order:updated' || lastWsEvent.type === 'order:created') {
      const updated = lastWsEvent.payload as OrderRecord;
      if (updated?.order_code && updated.order_code === activeTrackedCode) {
        setTrackedOrder(updated);
      }
      if (user?.role === 'CUSTOMER') {
        void loadMyOrders();
      }
    }
  }, [lastWsEvent, activeTrackedCode, user, loadMyOrders]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveTrackedCode(inputCode.trim().toUpperCase());
  };

  const activeIdx = trackedOrder ? ORDER_STEPS.indexOf(trackedOrder.status) : -1;

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100">
            {t('trackTitle')}
          </h2>
          <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                wsConnected ? 'bg-emerald-600' : 'bg-amber-500'
              }`}
            />
            <span>
              {wsConnected
                ? lang === 'hi'
                  ? 'लाइव WebSocket सिंक जुड़ा है — बिना रीफ्रेश किए स्थिति अपडेट होगी'
                  : 'Live WebSocket sync connected — status updates appear automatically'
                : 'Reconnecting live sync...'}
            </span>
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value)}
              placeholder={t('enterOrderCode')}
              className="pl-9 pr-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#171A21] font-mono uppercase"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 text-white text-sm font-semibold cursor-pointer"
          >
            {t('trackBtn')}
          </button>
        </form>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {trackedOrder && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-200 dark:border-stone-800">
            <div>
              <div className="text-xs text-stone-500 dark:text-stone-400">
                {trackedOrder.order_type.replace('_', ' ')} · {trackedOrder.table_or_address}
              </div>
              <h3 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100 font-mono">
                {trackedOrder.order_code}
              </h3>
            </div>

            <div className="text-right">
              <div className="text-xs text-stone-500 dark:text-stone-400">
                {trackedOrder.customer_name}
              </div>
              <div className="font-mono text-lg font-bold tabular-nums text-stone-900 dark:text-stone-100">
                ₹{trackedOrder.total_amount.toFixed(2)}
              </div>
            </div>
          </div>

          {trackedOrder.status === 'REJECTED' ? (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex items-start gap-3">
              <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-red-800 dark:text-red-300">
                  {t('statusREJECTED')}
                </div>
                <p className="text-xs text-red-700 dark:text-red-400 mt-0.5">
                  {trackedOrder.rejection_reason || 'Order could not be fulfilled.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {ORDER_STEPS.map((step, i) => {
                const done = i <= activeIdx;
                const current = i === activeIdx;
                return (
                  <div
                    key={step}
                    className={`p-3 rounded-xl border text-center space-y-1.5 transition-colors ${
                      current
                        ? 'border-orange-600 bg-orange-50 dark:bg-orange-950/40'
                        : done
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20'
                        : 'border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30 opacity-60'
                    }`}
                  >
                    <div className="flex justify-center">
                      {step === 'COMPLETED' && done ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      ) : step === 'READY' && done ? (
                        <PackageCheck className="w-5 h-5 text-emerald-600" />
                      ) : step === 'PREPARING' && done ? (
                        <UtensilsCrossed className="w-5 h-5 text-orange-600" />
                      ) : (
                        <Clock
                          className={`w-5 h-5 ${
                            done ? 'text-emerald-600' : 'text-stone-400'
                          }`}
                        />
                      )}
                    </div>
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                      {t(`status${step}`)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Itemized Transparent Receipt */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                Items Ordered
              </h4>
              <div className="divide-y divide-stone-200 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden text-xs">
                {trackedOrder.items.map((item) => (
                  <div key={item.id} className="p-3 flex justify-between">
                    <span className="font-medium text-stone-900 dark:text-stone-100">
                      {item.quantity} × {lang === 'hi' ? item.dish_name_hi : item.dish_name_en}
                    </span>
                    <span className="font-mono tabular-nums text-stone-700 dark:text-stone-300">
                      ₹{item.line_total.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 space-y-1.5 text-xs">
              <div className="font-semibold text-stone-900 dark:text-stone-100 mb-2">
                {t('pricingBreakdown')}
              </div>
              <div className="flex justify-between text-stone-600 dark:text-stone-300">
                <span>{t('subtotal')}</span>
                <span className="font-mono tabular-nums">₹{trackedOrder.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-stone-600 dark:text-stone-300">
                <span>{t('gstLabel')}</span>
                <span className="font-mono tabular-nums">₹{trackedOrder.gst_amount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-stone-600 dark:text-stone-300">
                <span>{t('packagingFee')}</span>
                <span className="font-mono tabular-nums">
                  ₹{trackedOrder.packaging_fee.toFixed(2)}
                </span>
              </div>
              <div className="pt-2 border-t border-stone-200 dark:border-stone-800 flex justify-between font-bold text-sm text-stone-900 dark:text-stone-100">
                <span>{t('payableTotal')}</span>
                <span className="font-mono tabular-nums">
                  ₹{trackedOrder.total_amount.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Logged-in Customer Order History */}
      {user?.role === 'CUSTOMER' && (
        <div className="space-y-3">
          <h3 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
            {t('orderHistory')}
          </h3>
          {myOrders.length === 0 ? (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              No previous orders placed under this account yet.
            </p>
          ) : (
            <div className="divide-y divide-stone-200 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-[#171A21] overflow-hidden">
              {myOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-stone-900 dark:text-stone-100">
                      {ord.order_code} · {t(`status${ord.status}`)}
                    </div>
                    <div className="text-stone-500 dark:text-stone-400">
                      {ord.created_at} · {ord.items.map((i) => `${i.quantity}× ${i.dish_name_en}`).join(', ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-semibold tabular-nums">
                      ₹{ord.total_amount.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTrackedCode(ord.order_code)}
                      className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 font-medium cursor-pointer"
                    >
                      {t('trackBtn')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
