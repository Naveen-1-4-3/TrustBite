import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowRight, QrCode, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AppView } from './Navbar';

export function HomeHero({ onNavigate }: { onNavigate: (view: AppView) => void }) {
  const { t, lang, wsConnected } = useApp();
  const [showQr, setShowQr] = useState(false);

  const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <section className="border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-[#13161C]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 lg:py-14 space-y-10">
        {/* Balanced 2-Column Split Hero */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between gap-6 py-2">
            <div className="space-y-4">
              <div className="text-xs font-medium text-stone-500 dark:text-stone-400 flex flex-wrap items-center gap-2">
                <span>FSSAI Reg #12226026000482</span>
                <span aria-hidden="true">·</span>
                <span>Jaipur Indian Kitchen</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  {wsConnected ? t('liveDemoBanner') : 'Connecting'}
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-stone-900 dark:text-stone-100 leading-[1.12] [text-wrap:balance]">
                {t('heroTitle')}
              </h1>

              <p className="text-sm sm:text-base text-stone-600 dark:text-stone-300 leading-relaxed max-w-xl">
                {t('heroSub')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('menu')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                <span>{t('exploreMenu')}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('transparency')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 text-sm font-semibold cursor-pointer transition-colors"
              >
                <span>{t('openTransparency')}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowQr((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium cursor-pointer transition-colors"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                <span>{t('shareQr')}</span>
              </button>
            </div>

            {showQr && shareUrl && (
              <div className="p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 flex items-center gap-4">
                <div className="p-2 rounded-lg bg-white shrink-0">
                  <QRCodeSVG value={shareUrl} size={84} />
                </div>
                <div className="min-w-0 space-y-1 text-xs">
                  <div className="font-semibold text-stone-900 dark:text-stone-100">
                    {lang === 'hi' ? 'मोबाइल से लाइव ऑर्डर डेमो' : 'Open on Mobile for Live Order Sync'}
                  </div>
                  <p className="font-mono text-[11px] text-stone-500 dark:text-stone-400 break-all">
                    {shareUrl}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[260px] rounded-2xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-100 dark:bg-stone-900">
              <img
                src="/src/assets/images/hero_indian_thali_1797585117212.jpg"
                alt="TrustBite Classic Indian Thali served fresh in dining hall"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* 3 Core Pillars Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8 border-t border-stone-200 dark:border-stone-800">
          {[
            { title: t('pillar1Title'), desc: t('pillar1Desc') },
            { title: t('pillar2Title'), desc: t('pillar2Desc') },
            { title: t('pillar3Title'), desc: t('pillar3Desc') },
          ].map((p) => (
            <div key={p.title} className="space-y-1.5">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                {p.title}
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                {p.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
