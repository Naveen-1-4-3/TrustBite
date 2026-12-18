import { useMemo, useState } from 'react';
import { Info, Plus, Search } from 'lucide-react';
import type { Dish } from '../types';
import { useApp } from '../context/AppContext';
import { DishDetailModal } from './DishDetailModal';

export function DishCard({ dish, onInspect }: { dish: Dish; onInspect: (d: Dish) => void }) {
  const { lang, t, addToCart } = useApp();
  const [imgFailed, setImgFailed] = useState(false);

  const name = lang === 'hi' ? dish.name_hi : dish.name_en;
  const desc = lang === 'hi' ? dish.description_hi : dish.description_en;

  return (
    <article className="group flex flex-col rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 overflow-hidden transition-transform duration-200 hover:-translate-y-0.5">
      <div className="relative aspect-[4/3] bg-stone-50 dark:bg-stone-900/70 overflow-hidden">
        {dish.image_url && dish.image_verified !== false && !dish.image_expired && !imgFailed ? (
          <img
            src={dish.image_url}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center p-4 text-center text-stone-500 dark:text-stone-400">
            <span className="text-xs font-medium">yet to be upload today&apos;s image</span>
          </div>
        )}
        {!dish.available && (
          <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
            <span className="px-3 py-1 rounded bg-stone-900/90 text-white text-xs font-semibold">
              {t('unavailable')}
            </span>
          </div>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-1.5">
          {/* Clean unboxed metadata */}
          <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
            <span>{dish.cooking_method}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{dish.serving_weight_g}g</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{dish.calories} kcal</span>
          </div>

          <div className="flex items-start justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100 leading-snug">
              {name}
            </h3>
            <span className="font-mono text-base font-semibold tabular-nums text-stone-900 dark:text-stone-100 shrink-0">
              ₹{dish.base_price}
            </span>
          </div>

          <p className="text-xs text-stone-600 dark:text-stone-400 line-clamp-2 leading-relaxed">
            {desc}
          </p>

          {dish.image_verified === false && (
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
              {t('pendingSupervisor')}
            </p>
          )}
        </div>

        <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onInspect(dish)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('inspectDish')}</span>
          </button>

          <button
            type="button"
            disabled={!dish.available}
            onClick={() => addToCart(dish)}
            className="inline-flex items-center justify-center gap-1 py-2 px-3.5 rounded-lg bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-700 disabled:bg-stone-300 dark:disabled:bg-stone-700 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('addToBag')}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

export function MenuSection() {
  const { categories, dishes, lang, t, loadingData } = useApp();
  const [selectedCat, setSelectedCat] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [veganOnly, setVeganOnly] = useState(false);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [inspectDish, setInspectDish] = useState<Dish | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dishes.filter((d) => {
      if (selectedCat !== 'all' && d.category_id !== selectedCat) return false;
      if (veganOnly && !d.is_vegan) return false;
      if (availableOnly && !d.available) return false;
      if (q) {
        const hay = `${d.name_en} ${d.name_hi} ${d.description_en} ${d.description_hi}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dishes, selectedCat, search, veganOnly, availableOnly]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100">
            {t('navMenu')}
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            {lang === 'hi'
              ? 'हर व्यंजन के साथ उसकी सामग्री, ताज़गी, पोषण और सटीक बिल देखें।'
              : 'Every dish includes full ingredient batch dates, per-serving nutrition, and transparent pricing.'}
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchMenu')}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#171A21] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-600"
          />
        </div>
      </div>

      {/* Category Filter Bar + Dietary Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-stone-200 dark:border-stone-800">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-100 dark:bg-stone-900 overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSelectedCat('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              selectedCat === 'all'
                ? 'bg-white dark:bg-[#171A21] text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            {t('allCategories')}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCat(cat.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                selectedCat === cat.id
                  ? 'bg-white dark:bg-[#171A21] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              {lang === 'hi' ? cat.name_hi : cat.name_en}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs font-medium text-stone-700 dark:text-stone-300">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={veganOnly}
              onChange={(e) => setVeganOnly(e.target.checked)}
              className="rounded border-stone-300 text-orange-600 focus:ring-orange-600"
            />
            <span>{t('veganOnly')}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={availableOnly}
              onChange={(e) => setAvailableOnly(e.target.checked)}
              className="rounded border-stone-300 text-orange-600 focus:ring-orange-600"
            />
            <span>{t('availableOnly')}</span>
          </label>
        </div>
      </div>

      {loadingData ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-80 rounded-xl bg-stone-200/70 dark:bg-stone-800/60 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21]">
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {lang === 'hi'
              ? 'आपकी खोज से मेल खाने वाला कोई व्यंजन नहीं मिला।'
              : 'No dishes match your current filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((dish) => (
            <DishCard key={dish.id} dish={dish} onInspect={setInspectDish} />
          ))}
        </div>
      )}

      {inspectDish && (
        <DishDetailModal dish={inspectDish} onClose={() => setInspectDish(null)} />
      )}
    </section>
  );
}
