import { useState } from 'react';
import {
  AlertTriangle,
  Flame,
  Leaf,
  Plus,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Dish } from '../types';
import { useApp } from '../context/AppContext';
import { FreshnessIndicator } from './StatusIndicators';

export function DishDetailModal({ dish, onClose }: { dish: Dish; onClose: () => void }) {
  const { lang, t, addToCart, setCartOpen } = useApp();
  const [imgError, setImgError] = useState(false);

  const name = lang === 'hi' ? dish.name_hi : dish.name_en;
  const desc = lang === 'hi' ? dish.description_hi : dish.description_en;

  const highSugar = dish.sugar_g >= 15;
  const highFat = dish.total_fat_g >= 20 || dish.saturated_fat_g >= 8;
  const highSodium = dish.sodium_mg >= 700;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={name}
    >
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 shadow-2xl">
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 bg-white/95 dark:bg-[#171A21]/95 backdrop-blur-sm border-b border-stone-200 dark:border-stone-800">
          <div>
            <h2 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100">
              {name}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {dish.is_veg ? (lang === 'hi' ? 'शाकाहारी' : 'Vegetarian') : 'Non-Veg'}
              {dish.is_vegan ? ` · ${lang === 'hi' ? 'वीगन' : 'Vegan'}` : ''} ·{' '}
              {dish.standardized_serving_label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-lg text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-8">
          {/* Top Overview Grid */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-5 space-y-2">
              <div className="aspect-[4/3] rounded-xl overflow-hidden bg-stone-50 dark:bg-stone-900/70 border border-stone-200 dark:border-stone-700">
                {dish.image_url && dish.image_verified !== false && !dish.image_expired && !imgError ? (
                  <img
                    src={dish.image_url}
                    alt={name}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-4 text-center text-stone-500 dark:text-stone-400">
                    <span className="text-xs font-medium">yet to be upload today&apos;s image</span>
                  </div>
                )}
              </div>
              {dish.image_verified === false ? (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  Photo uploaded by staff · {t('pendingSupervisor')}
                </p>
              ) : dish.verified_by ? (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {t('verifiedBy')}: {dish.verified_by}
                </p>
              ) : null}
            </div>

            <div className="md:col-span-7 space-y-4">
              <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-300">{desc}</p>

              {/* Portion & Pricing Transparency */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-stone-200 dark:border-stone-800">
                <div className="p-3 rounded-lg bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800">
                  <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                    <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('servingWeight')}</span>
                  </div>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    ~{dish.serving_weight_g}g · {dish.pieces_per_serving}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800">
                  <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                    <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('cookingMethod')}</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-stone-900 dark:text-stone-100">
                    {dish.cooking_method}
                  </p>
                </div>
              </div>

              {/* Exact Pricing Transparency */}
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 space-y-2 text-xs">
                <div className="font-semibold text-stone-900 dark:text-stone-100">
                  {t('pricingBreakdown')}
                </div>
                <div className="flex justify-between text-stone-600 dark:text-stone-300">
                  <span>{t('basePrice')}</span>
                  <span className="font-mono tabular-nums">₹{dish.base_price.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-stone-600 dark:text-stone-300">
                  <span>{t('gstLabel')}</span>
                  <span className="font-mono tabular-nums">₹{dish.gst_amount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-stone-600 dark:text-stone-300">
                  <span>{t('packagingFee')} (Takeaway/Delivery)</span>
                  <span className="font-mono tabular-nums">₹{dish.packaging_charge.toFixed(2)}</span>
                </div>
                <div className="pt-2 border-t border-stone-200 dark:border-stone-800 flex justify-between font-semibold text-stone-900 dark:text-stone-100">
                  <span>{t('dineInTotal')}</span>
                  <span className="font-mono tabular-nums">₹{dish.dine_in_total.toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-semibold text-orange-700 dark:text-orange-400">
                  <span>{t('takeawayTotal')}</span>
                  <span className="font-mono tabular-nums">₹{dish.takeaway_total.toFixed(2)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={!dish.available}
                onClick={() => {
                  addToCart(dish);
                  onClose();
                  setCartOpen(true);
                }}
                className="w-full py-2.5 px-4 rounded-lg bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-700 disabled:bg-stone-300 dark:disabled:bg-stone-700 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {dish.available ? `${t('addToBag')} · ₹${dish.base_price}` : t('unavailable')}
                </span>
              </button>
            </div>
          </div>

          {/* Nutritional Transparency */}
          <div className="space-y-3 pt-4 border-t border-stone-200 dark:border-stone-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                {lang === 'hi' ? 'प्रति सर्विंग पोषण जानकारी' : 'Nutritional Information (Per Serving)'}
              </h3>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                {highSugar && (
                  <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-400">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    {t('highSugarWarn')}
                  </span>
                )}
                {highFat && (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    {t('highFatWarn')}
                  </span>
                )}
                {highSodium && (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    {t('highSodiumWarn')}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: t('calories'), val: `${dish.calories} kcal` },
                { label: t('protein'), val: `${dish.protein_g} g` },
                { label: t('carbs'), val: `${dish.carbs_g} g` },
                { label: t('totalFat'), val: `${dish.total_fat_g} g` },
                { label: t('satFat'), val: `${dish.saturated_fat_g} g` },
                { label: t('sugar'), val: `${dish.sugar_g} g` },
                { label: t('sodium'), val: `${dish.sodium_mg} mg` },
                { label: t('fiber'), val: `${dish.fiber_g} g` },
              ].map((m) => (
                <div
                  key={m.label}
                  className="p-3 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40"
                >
                  <div className="text-[11px] text-stone-500 dark:text-stone-400">{m.label}</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    {m.val}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-stone-600 dark:text-stone-300 pt-1">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Leaf className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                {dish.is_vegan ? 'Vegetarian · Vegan' : 'Vegetarian'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong>{t('allergens')}:</strong>{' '}
                {dish.allergens.length > 0 ? dish.allergens.join(', ') : t('noAllergens')}
              </span>
            </div>
          </div>

          {/* Cooking & Preparation Transparency */}
          <div className="space-y-3 pt-4 border-t border-stone-200 dark:border-stone-800">
            <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              {t('cookingPrep')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-lg border border-stone-200 dark:border-stone-800 space-y-1">
                <div className="text-stone-500 dark:text-stone-400">{t('prepStyle')}</div>
                <div className="font-medium text-stone-900 dark:text-stone-100">{dish.prep_style}</div>
              </div>
              <div className="p-3.5 rounded-lg border border-stone-200 dark:border-stone-800 space-y-1">
                <div className="text-stone-500 dark:text-stone-400">{t('cookingOil')}</div>
                <div className="font-medium text-stone-900 dark:text-stone-100">
                  {lang === 'hi' ? dish.cooking_oil_hi : dish.cooking_oil_en}
                </div>
              </div>
              <div className="p-3.5 rounded-lg border border-stone-200 dark:border-stone-800 space-y-1">
                <div className="text-stone-500 dark:text-stone-400">
                  {lang === 'hi' ? 'ताज़ा बनाम फ्रोज़न व रंग' : 'Fresh vs Frozen & Additives'}
                </div>
                <div className="font-medium text-stone-900 dark:text-stone-100">
                  {dish.uses_frozen ? 'Contains frozen component' : '100% Fresh non-frozen ingredients'} ·{' '}
                  {dish.added_sugar ? 'Contains added sugar' : 'No added refined sugar'} ·{' '}
                  {dish.artificial_color ? 'Artificial colour used' : 'Zero artificial colours'}
                </div>
              </div>
              <div className="p-3.5 rounded-lg border border-stone-200 dark:border-stone-800 space-y-1">
                <div className="flex items-center gap-1.5 text-stone-500 dark:text-stone-400">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  <span>{t('oilPolicy')}</span>
                </div>
                <div className="font-medium text-stone-900 dark:text-stone-100">
                  {lang === 'hi' ? dish.oil_reuse_policy_hi : dish.oil_reuse_policy_en}
                </div>
              </div>
            </div>
          </div>

          {/* Ingredient & Freshness Timeline */}
          <div className="space-y-3 pt-4 border-t border-stone-200 dark:border-stone-800">
            <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              {t('ingredientsUsed')}
            </h3>
            <div className="divide-y divide-stone-200 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
              {dish.ingredients.map((ing) => {
                const ingName = lang === 'hi' ? ing.name_hi : ing.name_en;
                const qtyLabel = lang === 'hi' ? ing.quantity_label_hi : ing.quantity_label_en;
                const storage = lang === 'hi' ? ing.storage_condition_hi : ing.storage_condition_en;
                return (
                  <div
                    key={ing.ingredient_id}
                    className="p-3.5 bg-white dark:bg-[#171A21] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                          {ingName}
                        </span>
                        <span className="text-xs text-stone-500 dark:text-stone-400">
                          ({qtyLabel})
                        </span>
                      </div>
                      <div className="text-xs text-stone-500 dark:text-stone-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          {t('purchased')}: <span className="font-mono tabular-nums">{ing.purchase_date}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t('expires')}: <span className="font-mono tabular-nums">{ing.expiry_date}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{storage}</span>
                        {ing.supplier_name && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {t('supplier')}: {ing.supplier_name}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      <FreshnessIndicator
                        status={ing.freshness_status}
                        daysRemaining={ing.days_remaining}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
