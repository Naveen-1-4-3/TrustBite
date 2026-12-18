import { useMemo, useState } from 'react';
import { Check, Info } from 'lucide-react';
import type { Dish } from '../types';
import { DIET_OPTIONS } from '../i18n';
import { useApp } from '../context/AppContext';
import { DishCard } from './MenuSection';
import { DishDetailModal } from './DishDetailModal';

function matchesPreference(dish: Dish, pref: string): boolean {
  if (dish.diet_tags.includes(pref)) return true;
  switch (pref) {
    case 'Weight Loss':
      return dish.calories <= 320 && dish.total_fat_g <= 12;
    case 'Weight Gain':
      return dish.calories >= 420 || dish.protein_g >= 16;
    case 'High Protein':
      return dish.protein_g >= 12;
    case 'Low Sugar':
      return dish.sugar_g <= 4;
    case 'Low Fat':
      return dish.total_fat_g <= 8;
    case 'Low Sodium':
      return dish.sodium_mg <= 450;
    case 'Diabetic-Friendly Options':
      return dish.sugar_g <= 4 && !dish.added_sugar && dish.fiber_g >= 3;
    case 'Balanced Diet':
      return dish.protein_g >= 9 && dish.fiber_g >= 4 && dish.sugar_g <= 8;
    default:
      return false;
  }
}

export function DietPlannerSection() {
  const { dishes, lang, t } = useApp();
  const [selectedPrefs, setSelectedPrefs] = useState<string[]>(['High Protein']);
  const [inspectDish, setInspectDish] = useState<Dish | null>(null);

  const togglePref = (pref: string) => {
    setSelectedPrefs((prev) =>
      prev.includes(pref) ? prev.filter((p) => p !== pref) : [...prev, pref]
    );
  };

  const matchingDishes = useMemo(() => {
    if (selectedPrefs.length === 0) return dishes;
    return dishes.filter((d) => selectedPrefs.every((p) => matchesPreference(d, p)));
  }, [dishes, selectedPrefs]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100">
            {t('dietTitle')}
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400 max-w-2xl">
            {t('dietSub')}
          </p>
        </div>

        {selectedPrefs.length > 0 && (
          <button
            type="button"
            onClick={() => setSelectedPrefs([])}
            className="text-xs font-medium text-orange-700 dark:text-orange-400 hover:underline self-start md:self-auto cursor-pointer"
          >
            {t('clearFilters')}
          </button>
        )}
      </div>

      {/* Multi-select Dietary Preference Controls */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-4">
        <div className="flex flex-wrap gap-2.5">
          {DIET_OPTIONS.map((opt) => {
            const active = selectedPrefs.includes(opt);
            return (
              <button
                key={opt}
                type="button"
                onClick={() => togglePref(opt)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-orange-700 dark:bg-orange-600 border-orange-700 dark:border-orange-600 text-white'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-stone-400 dark:hover:border-stone-500'
                }`}
              >
                {active && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                <span>{t(opt)}</span>
              </button>
            );
          })}
        </div>

        {/* Non-medical disclaimer */}
        <div className="flex items-start gap-2.5 pt-3 border-t border-stone-200 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-400">
          <Info className="w-4 h-4 shrink-0 text-stone-500 mt-0.5" aria-hidden="true" />
          <p>{t('dietDisclaimer')}</p>
        </div>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold text-stone-900 dark:text-stone-100">
          {t('matchingDishes')}:{' '}
          <span className="font-mono tabular-nums text-orange-700 dark:text-orange-400">
            {matchingDishes.length}
          </span>
        </span>
      </div>

      {matchingDishes.length === 0 ? (
        <div className="p-10 text-center rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] space-y-3">
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {lang === 'hi'
              ? 'इन सभी संयोजित आहार प्राथमिकताओं से मेल खाने वाला कोई व्यंजन नहीं है। कृपया कुछ फ़िल्टर हटाएँ।'
              : 'No dishes match every selected preference combined. Try removing one constraint.'}
          </p>
          <button
            type="button"
            onClick={() => setSelectedPrefs([])}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 cursor-pointer"
          >
            {t('clearFilters')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {matchingDishes.map((dish) => (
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
