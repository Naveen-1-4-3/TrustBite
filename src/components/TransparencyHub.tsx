import { useMemo, useState } from 'react';
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Info,
  MapPin,
  MessageSquare,
  Recycle,
  Star,
  Thermometer,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  FreshnessIndicator,
  SourceOriginIndicator,
  VerificationStatusIndicator,
} from './StatusIndicators';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

type TransparencyTab =
  | 'dashboard'
  | 'ingredients'
  | 'hygiene'
  | 'safety'
  | 'waste'
  | 'feedback';

export function TransparencyHub() {
  const { transparency, lang, t, theme, user, refreshTransparency, apiFetch } = useApp();
  const [activeTab, setActiveTab] = useState<TransparencyTab>('dashboard');

  // Review & Complaint submission states
  const [revOrderCode, setRevOrderCode] = useState('');
  const [revName, setRevName] = useState(user?.name || '');
  const [revComment, setRevComment] = useState('');
  const [ratings, setRatings] = useState({
    taste: 5,
    quality: 5,
    hygiene: 5,
    service: 5,
    value: 5,
  });
  const [revFeedbackMsg, setRevFeedbackMsg] = useState('');

  const [compOrderCode, setCompOrderCode] = useState('');
  const [compName, setCompName] = useState(user?.name || '');
  const [compCategory, setCompCategory] = useState('Food Quality');
  const [compSubject, setCompSubject] = useState('');
  const [compDesc, setCompDesc] = useState('');
  const [compMsg, setCompMsg] = useState('');

  const chartTextColor = theme === 'dark' ? '#D6D3D1' : '#44403C';
  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';

  const freshnessChartData = useMemo(() => {
    const m = transparency?.metrics;
    return {
      labels: [t('fresh'), t('nearingExpiry'), t('expired')],
      datasets: [
        {
          data: [
            m?.fresh_ingredients_count ?? 0,
            m?.nearing_expiry_count ?? 0,
            m?.expired_ingredients_count ?? 0,
          ],
          backgroundColor: ['#16A34A', '#D97706', '#DC2626'],
          borderWidth: 0,
        },
      ],
    };
  }, [transparency, t]);

  const wasteChartData = useMemo(() => {
    const rows = transparency?.metrics.monthly_wastage ?? [];
    return {
      labels: rows.map((r) => r.month),
      datasets: [
        {
          label: 'Total Waste (kg)',
          data: rows.map((r) => r.total_kg),
          backgroundColor: '#C2410C',
          borderRadius: 6,
        },
      ],
    };
  }, [transparency]);

  if (!transparency) {
    return (
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="h-64 rounded-xl bg-stone-200/70 dark:bg-stone-800/50 animate-pulse" />
      </section>
    );
  }

  const { metrics } = transparency;

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setRevFeedbackMsg('');
    const res = await apiFetch('/api/reviews', {
      method: 'POST',
      body: JSON.stringify({
        order_code: revOrderCode,
        customer_name: revName || user?.name || 'Guest',
        taste_rating: ratings.taste,
        quality_rating: ratings.quality,
        hygiene_rating: ratings.hygiene,
        service_rating: ratings.service,
        value_rating: ratings.value,
        comment: revComment,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setRevFeedbackMsg(data.error || 'Could not submit review.');
      return;
    }
    setRevComment('');
    setRevOrderCode('');
    setRevFeedbackMsg(
      lang === 'hi' ? 'समीक्षा सफलतापूर्वक दर्ज की गई!' : 'Review submitted publicly!'
    );
    await refreshTransparency();
  };

  const submitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setCompMsg('');
    const res = await apiFetch('/api/complaints', {
      method: 'POST',
      body: JSON.stringify({
        order_code: compOrderCode,
        customer_name: compName || user?.name || 'Guest',
        category: compCategory,
        subject: compSubject,
        description: compDesc,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setCompMsg(data.error || 'Could not file complaint.');
      return;
    }
    setCompSubject('');
    setCompDesc('');
    setCompMsg(
      lang === 'hi'
        ? 'शिकायत दर्ज हो गई है और पारदर्शिता लॉग में दिखाई गई है।'
        : 'Complaint logged for transparent staff resolution.'
    );
    await refreshTransparency();
  };

  const tabs: Array<{ id: TransparencyTab; label: string }> = [
    { id: 'dashboard', label: t('tabDashboard') },
    { id: 'ingredients', label: t('tabIngredients') },
    { id: 'hygiene', label: t('tabHygiene') },
    { id: 'safety', label: t('tabSafety') },
    { id: 'waste', label: t('tabWaste') },
    { id: 'feedback', label: t('tabFeedback') },
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100">
          {t('transTitle')}
        </h2>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400 max-w-3xl">
          {t('transSub')}
        </p>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-100 dark:bg-stone-900 overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === tab.id
                ? 'bg-white dark:bg-[#171A21] text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                label: t('pctIngredients'),
                value: `${metrics.pct_dishes_with_ingredients}%`,
                sub: `${metrics.total_dishes} / ${metrics.total_dishes} dishes documented`,
              },
              {
                label: t('pctNutrition'),
                value: `${metrics.pct_dishes_with_nutrition}%`,
                sub: 'Calories, macros, sodium & allergens',
              },
              {
                label: t('pctExpiry'),
                value: `${metrics.pct_ingredients_with_expiry}%`,
                sub: `${metrics.total_ingredients} active & quarantined batches`,
              },
              {
                label: t('hygieneVerified'),
                value: `${metrics.hygiene_verified_count} / ${metrics.hygiene_records_total}`,
                sub: `${metrics.hygiene_independently_verified_count} independently verified`,
              },
              {
                label: t('safetyDocs'),
                value: `${metrics.certifications_total}`,
                sub: `${metrics.certifications_independently_verified} independently verified`,
              },
              {
                label: t('complaintsResolved'),
                value: `${metrics.complaints_resolved} / ${metrics.complaints_total}`,
                sub: 'Open public resolution log',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-1"
              >
                <div className="text-xs text-stone-500 dark:text-stone-400">{kpi.label}</div>
                <div className="font-mono text-2xl font-bold tabular-nums text-stone-900 dark:text-stone-100">
                  {kpi.value}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400">{kpi.sub}</div>
              </div>
            ))}
          </div>

          {/* Interactive Chart.js Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-4">
              <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                {t('freshnessSummary')}
              </h3>
              <div className="h-64 flex items-center justify-center">
                <Doughnut
                  data={freshnessChartData}
                  options={{
                    maintainAspectRatio: false,
                    plugins: {
                      legend: {
                        position: 'bottom',
                        labels: { color: chartTextColor, boxWidth: 12 },
                      },
                    },
                  }}
                />
              </div>
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-4">
              <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                {t('monthlyWasteTitle')}
              </h3>
              <div className="h-64">
                <Bar
                  data={wasteChartData}
                  options={{
                    maintainAspectRatio: false,
                    plugins: {
                      legend: { display: false },
                    },
                    scales: {
                      x: { ticks: { color: chartTextColor }, grid: { display: false } },
                      y: {
                        ticks: { color: chartTextColor },
                        grid: { color: gridColor },
                        beginAtZero: true,
                      },
                    },
                  }}
                />
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 flex items-start gap-2.5 text-xs text-stone-600 dark:text-stone-400">
            <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              {lang === 'hi'
                ? 'यह डैशबोर्ड केवल रिकॉर्ड की गई पारदर्शिता और दस्तावेज़ीकरण कवरेज को मापता है, यह कोई काल्पनिक या गारंटीकृत सुरक्षा स्कोर नहीं है।'
                : 'This dashboard measures verified documentation and transparency coverage across menu items, inventory dates, hygiene logs, and complaint resolution — not an arbitrary safety score.'}
            </p>
          </div>
        </div>
      )}

      {/* TAB 2: INGREDIENTS */}
      {activeTab === 'ingredients' && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 text-stone-600 dark:text-stone-300">
                  <th className="py-3 px-4 font-semibold">Ingredient</th>
                  <th className="py-3 px-4 font-semibold">Stock</th>
                  <th className="py-3 px-4 font-semibold">{t('purchased')}</th>
                  <th className="py-3 px-4 font-semibold">{t('expires')}</th>
                  <th className="py-3 px-4 font-semibold">Freshness</th>
                  <th className="py-3 px-4 font-semibold">Supervisor Check</th>
                  <th className="py-3 px-4 font-semibold">{t('storage')}</th>
                  <th className="py-3 px-4 font-semibold">{t('supplier')}</th>
                  <th className="py-3 px-4 font-semibold">Dishes Linked</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                {transparency.ingredients.map((ing) => (
                  <tr key={ing.id} className="hover:bg-stone-50/60 dark:hover:bg-stone-900/40">
                    <td className="py-3 px-4 font-medium text-stone-900 dark:text-stone-100">
                      <div className="flex items-center gap-2.5">
                        {ing.photo_url &&
                          ing.verification_status === 'VERIFIED' &&
                          !ing.image_expired && (
                            <img
                              src={ing.photo_url}
                              alt={ing.name_en}
                              className="w-9 h-9 rounded-md object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                            />
                          )}
                        <span>{lang === 'hi' ? ing.name_hi : ing.name_en}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-stone-700 dark:text-stone-300">
                      {ing.stock_qty} {ing.unit}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-stone-600 dark:text-stone-400">
                      {ing.purchase_date}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-stone-600 dark:text-stone-400">
                      {ing.expiry_date}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <FreshnessIndicator
                        status={ing.freshness_status}
                        daysRemaining={ing.days_remaining}
                      />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <VerificationStatusIndicator status={ing.verification_status || 'VERIFIED'} />
                      {ing.verified_by && (
                        <div className="text-[10px] text-stone-500 dark:text-stone-400 mt-0.5">
                          {ing.verified_by}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-stone-600 dark:text-stone-400">
                      {lang === 'hi' ? ing.storage_condition_hi : ing.storage_condition_en}
                    </td>
                    <td className="py-3 px-4 text-stone-600 dark:text-stone-400">
                      <div>{ing.supplier_name || 'Local Verified'}</div>
                      {ing.supplier_fssai && (
                        <div className="font-mono text-[10px] opacity-75">
                          FSSAI: {ing.supplier_fssai}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-stone-600 dark:text-stone-400 max-w-xs">
                      {ing.linked_dishes.length > 0
                        ? ing.linked_dishes
                            .map((d) => (lang === 'hi' ? d.name_hi : d.name_en))
                            .join(', ')
                        : 'Quarantined / Not served'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: KITCHEN HYGIENE */}
      {activeTab === 'hygiene' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {transparency.hygieneRecords.map((rec) => {
              const showHygienePhoto =
                Boolean(rec.photo_url) &&
                rec.verification_status === 'VERIFIED' &&
                !rec.image_expired;
              return (
              <article
                key={rec.id}
                className="rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 overflow-hidden flex flex-col"
              >
                <div className="aspect-[16/10] bg-stone-50 dark:bg-stone-900/70 border-b border-stone-200 dark:border-stone-800 overflow-hidden">
                  {showHygienePhoto ? (
                    <img
                      src={rec.photo_url}
                      alt={rec.area_name_en}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-4 text-center text-stone-500 dark:text-stone-400">
                      <span className="text-xs font-medium">
                        yet to be upload today&apos;s image
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100">
                        {lang === 'hi' ? rec.area_name_hi : rec.area_name_en}
                      </h3>
                      <VerificationStatusIndicator status={rec.verification_status} />
                    </div>
                    <p className="font-medium text-stone-700 dark:text-stone-300">
                      {rec.cleaning_status}
                      {rec.temp_celsius !== null && (
                        <span className="ml-2 font-mono tabular-nums text-sky-700 dark:text-sky-400">
                          ({rec.temp_celsius}°C)
                        </span>
                      )}
                    </p>
                    <p className="text-stone-600 dark:text-stone-400 leading-relaxed">
                      {lang === 'hi' ? rec.inspector_notes_hi : rec.inspector_notes_en}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-stone-100 dark:border-stone-800 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                      <span>{rec.captured_at}</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" aria-hidden="true" />
                        {rec.gps_coords}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <SourceOriginIndicator source={rec.verification_source} />
                      {rec.verified_by && (
                        <span className="text-[11px] text-stone-500 dark:text-stone-400">
                          {t('verifiedBy')}: {rec.verified_by}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </article>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Cleaning Checklists */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-orange-700 dark:text-orange-400" />
                <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                  {lang === 'hi' ? 'सफाई जांच सूची (Cleaning Checklists)' : 'Daily Cleaning Checklists'}
                </h3>
              </div>
              <div className="divide-y divide-stone-200 dark:divide-stone-800 text-xs">
                {transparency.cleaningChecklists.map((c) => (
                  <div key={c.id} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-stone-900 dark:text-stone-100">
                        {lang === 'hi' ? c.task_hi : c.task_en}
                      </div>
                      <div className="text-stone-500 dark:text-stone-400 mt-0.5">
                        {c.area_name_en} · {c.frequency} · {c.completed_by} ({c.last_completed_at})
                      </div>
                    </div>
                    <VerificationStatusIndicator status={c.status} />
                  </div>
                ))}
              </div>
            </div>

            {/* Temperature Logs */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Thermometer className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                  {lang === 'hi' ? 'फ्रिज व फ्रीज़र तापमान लॉग' : 'Refrigerator & Freezer Temperature Logs'}
                </h3>
              </div>
              <div className="divide-y divide-stone-200 dark:divide-stone-800 text-xs">
                {transparency.temperatureLogs.map((tl) => (
                  <div key={tl.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-medium text-stone-900 dark:text-stone-100">
                        {lang === 'hi' ? tl.unit_name_hi : tl.unit_name_en}
                      </div>
                      <div className="text-stone-500 dark:text-stone-400 mt-0.5">
                        Target: {tl.target_range} · {tl.recorded_by} ({tl.recorded_at})
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100">
                        {tl.recorded_temp_c}°C
                      </div>
                      <VerificationStatusIndicator status={tl.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: FOOD SAFETY & CERTIFICATIONS */}
      {activeTab === 'safety' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {transparency.certifications.map((cert) => (
            <div
              key={cert.id}
              className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-orange-700 dark:text-orange-400 shrink-0" />
                  <div>
                    <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                      {lang === 'hi' ? cert.title_hi : cert.title_en}
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {cert.doc_type} · {cert.issued_by}
                    </p>
                  </div>
                </div>
                <VerificationStatusIndicator status={cert.verification_status} />
              </div>

              <div className="p-3 rounded-lg bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 flex flex-wrap justify-between gap-2 text-xs">
                <div>
                  <span className="text-stone-500 dark:text-stone-400">Reg / Ref #: </span>
                  <span className="font-mono font-semibold text-stone-900 dark:text-stone-100">
                    {cert.registration_number}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-stone-600 dark:text-stone-300">
                  {cert.valid_from} → {cert.valid_until}
                </div>
              </div>

              <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                {lang === 'hi' ? cert.summary_hi : cert.summary_en}
              </p>

              {cert.photo_url &&
              cert.verification_status === 'VERIFIED' &&
              !cert.image_expired ? (
                <div className="rounded-lg overflow-hidden border border-stone-200 dark:border-stone-800 aspect-[16/7] bg-stone-100 dark:bg-stone-900">
                  <img
                    src={cert.photo_url}
                    alt={cert.title_en}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (cert.photo_url || cert.image_expired) ? (
                <div className="rounded-lg border border-stone-200 dark:border-stone-800 aspect-[16/7] bg-stone-50 dark:bg-stone-900/70 flex items-center justify-center p-3 text-center text-xs text-stone-500 dark:text-stone-400">
                  yet to be upload today&apos;s image
                </div>
              ) : null}

              <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
                <SourceOriginIndicator source={cert.verification_source} />
                {cert.verified_by && (
                  <span className="text-[11px] text-stone-500 dark:text-stone-400">
                    {t('verifiedBy')}: {cert.verified_by}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 5: FOOD WASTE */}
      {activeTab === 'waste' && (
        <div className="space-y-6">
          <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 flex items-start gap-2.5 text-xs text-stone-700 dark:text-stone-300">
            <Recycle className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400 mt-0.5" />
            <p>
              {lang === 'hi'
                ? 'हमारी रसोई में बचे हुए पके भोजन को अगले दिन दोबारा गर्म करके नहीं परोसा जाता। सभी जैविक छिलके और समाप्त बैच नगर निगम खाद संयंत्र में भेजे जाते हैं।'
                : 'Zero-Reheat Policy: Leftover prepared food at closing is never reheated or served the next day. Organic trimmings and expired quarantined items are sent to municipal composting.'}
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 text-stone-600 dark:text-stone-300">
                    <th className="py-3 px-4 font-semibold">Date</th>
                    <th className="py-3 px-4 font-semibold">Item</th>
                    <th className="py-3 px-4 font-semibold">Category</th>
                    <th className="py-3 px-4 font-semibold">Quantity</th>
                    <th className="py-3 px-4 font-semibold">Reason</th>
                    <th className="py-3 px-4 font-semibold">Disposal Method</th>
                    <th className="py-3 px-4 font-semibold">Supervisor Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                  {transparency.foodWastage.map((w) => (
                    <tr key={w.id}>
                      <td className="py-3 px-4 font-mono tabular-nums text-stone-600 dark:text-stone-400">
                        {w.date}
                      </td>
                      <td className="py-3 px-4 font-medium text-stone-900 dark:text-stone-100">
                        <div className="flex items-center gap-2.5">
                          {w.photo_url &&
                            w.verification_status === 'VERIFIED' &&
                            !w.image_expired && (
                              <img
                                src={w.photo_url}
                                alt={w.item_name_en}
                                className="w-9 h-9 rounded-md object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                              />
                            )}
                          <span>{lang === 'hi' ? w.item_name_hi : w.item_name_en}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-stone-600 dark:text-stone-300">
                        {w.category.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                        {w.quantity && w.quantity > 0 ? w.quantity : w.quantity_kg} {w.unit || 'kg'}
                      </td>
                      <td className="py-3 px-4 text-stone-600 dark:text-stone-400">
                        {lang === 'hi' ? w.reason_hi : w.reason_en}
                      </td>
                      <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400">
                        {lang === 'hi' ? w.disposal_method_hi : w.disposal_method_en}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <VerificationStatusIndicator status={w.verification_status || 'VERIFIED'} />
                        {w.verified_by && (
                          <div className="text-[10px] text-stone-500 dark:text-stone-400 mt-0.5">
                            {w.verified_by}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: REVIEWS & COMPLAINTS */}
      {activeTab === 'feedback' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Submit Review */}
            <form
              onSubmit={submitReview}
              className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-4"
            >
              <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                {t('submitReview')}
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={revName}
                  onChange={(e) => setRevName(e.target.value)}
                  placeholder={t('customerName')}
                  className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
                <input
                  type="text"
                  value={revOrderCode}
                  onChange={(e) => setRevOrderCode(e.target.value)}
                  placeholder="Order Code (e.g. TB-1042)"
                  className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>

              <div className="grid grid-cols-5 gap-2 text-center text-[11px]">
                {(['taste', 'quality', 'hygiene', 'service', 'value'] as const).map((k) => (
                  <div key={k} className="p-2 rounded-lg bg-stone-50 dark:bg-stone-900">
                    <div className="capitalize text-stone-500 dark:text-stone-400">{k}</div>
                    <select
                      value={ratings[k]}
                      onChange={(e) => setRatings((r) => ({ ...r, [k]: Number(e.target.value) }))}
                      className="mt-1 font-mono font-bold bg-transparent text-stone-900 dark:text-stone-100 cursor-pointer"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n} className="bg-white dark:bg-stone-900">
                          {n} ★
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <textarea
                required
                rows={2}
                value={revComment}
                onChange={(e) => setRevComment(e.target.value)}
                placeholder="Share your honest experience about taste, hygiene, and portion..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              />
              {revFeedbackMsg && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">{revFeedbackMsg}</p>
              )}
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 text-white text-xs font-semibold cursor-pointer"
              >
                {t('submitReview')}
              </button>
            </form>

            {/* File Complaint */}
            <form
              onSubmit={submitComplaint}
              className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-4"
            >
              <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                {t('fileComplaint')}
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={compName}
                  onChange={(e) => setCompName(e.target.value)}
                  placeholder={t('customerName')}
                  className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
                <select
                  value={compCategory}
                  onChange={(e) => setCompCategory(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                >
                  <option value="Food Quality">Food Quality</option>
                  <option value="Hygiene">Hygiene</option>
                  <option value="Packaging">Packaging</option>
                  <option value="Billing / Pricing">Billing / Pricing</option>
                  <option value="Nutrition & Labeling">Nutrition & Labeling</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="text"
                  value={compSubject}
                  onChange={(e) => setCompSubject(e.target.value)}
                  placeholder="Brief issue summary"
                  className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
                <input
                  type="text"
                  value={compOrderCode}
                  onChange={(e) => setCompOrderCode(e.target.value)}
                  placeholder="Order Code (optional)"
                  className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <textarea
                required
                rows={2}
                value={compDesc}
                onChange={(e) => setCompDesc(e.target.value)}
                placeholder="Describe what happened so our team can resolve and publish the fix..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              />
              {compMsg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{compMsg}</p>}
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold cursor-pointer"
              >
                {t('fileComplaint')}
              </button>
            </form>
          </div>

          {/* Public Reviews & Complaints Logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Verified Customer Reviews (PII Masked)
              </h3>
              {transparency.reviews.map((r) => (
                <div
                  key={r.id}
                  className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-900 dark:text-stone-100">
                      {r.customer_display_name}
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      {r.verified_order ? 'Verified Order' : 'Customer Review'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 font-mono tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
                    <span className="inline-flex items-center gap-0.5">
                      <Star className="w-3 h-3 text-amber-500 fill-amber-500" /> Taste {r.taste_rating}
                    </span>
                    <span>Quality {r.quality_rating}</span>
                    <span>Hygiene {r.hygiene_rating}</span>
                    <span>Service {r.service_rating}</span>
                    <span>Value {r.value_rating}</span>
                  </div>
                  <p className="text-stone-700 dark:text-stone-300 leading-relaxed">{r.comment}</p>
                  {r.staff_reply && (
                    <div className="mt-2 p-2.5 rounded-lg bg-stone-50 dark:bg-stone-900/70 text-stone-600 dark:text-stone-300">
                      <span className="font-semibold">Kitchen Response: </span>
                      {r.staff_reply}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-3">
              <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Complaint Resolution History
              </h3>
              {transparency.complaints.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-stone-900 dark:text-stone-100">
                      {c.subject}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        c.status === 'RESOLVED'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : c.status === 'INVESTIGATING'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      {c.status}
                    </span>
                  </div>
                  <div className="text-stone-500 dark:text-stone-400">
                    {c.customer_display_name} · {c.category} · {c.created_at}
                  </div>
                  <p className="text-stone-700 dark:text-stone-300">{c.description}</p>
                  {c.resolution_notes && (
                    <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200">
                      <span className="font-semibold">Resolution: </span>
                      {c.resolution_notes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
