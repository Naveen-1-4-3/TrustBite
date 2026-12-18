import { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Navbar, type AppView } from './components/Navbar';
import { HomeHero } from './components/HomeHero';
import { MenuSection } from './components/MenuSection';
import { DietPlannerSection } from './components/DietPlannerSection';
import { TransparencyHub } from './components/TransparencyHub';
import { OrderTrackerSection } from './components/OrderTrackerSection';
import { StaffPortal } from './components/StaffPortal';
import { CartDrawer } from './components/CartDrawer';
import { AuthModal } from './components/AuthModal';

function TrustBiteShell() {
  const { t, lang } = useApp();
  const [activeView, setActiveView] = useState<AppView>('home');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] dark:bg-[#0F1115] text-stone-900 dark:text-stone-100">
      <Navbar
        activeView={activeView}
        onNavigate={(v) => {
          setActiveView(v);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      <main className="flex-1">
        {activeView === 'home' && (
          <>
            <HomeHero onNavigate={setActiveView} />
            <MenuSection />
          </>
        )}
        {activeView === 'menu' && <MenuSection />}
        {activeView === 'diet' && <DietPlannerSection />}
        {activeView === 'transparency' && <TransparencyHub />}
        {activeView === 'track' && <OrderTrackerSection />}
        {activeView === 'staff' && <StaffPortal />}
      </main>

      <footer className="border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-[#13161C] py-8 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-stone-500 dark:text-stone-400">
          <div>
            <span className="font-display font-bold text-stone-900 dark:text-stone-100">
              {t('brand')}
            </span>{' '}
            · {t('tagline')}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveView('transparency')}
              className="hover:text-stone-900 dark:hover:text-white cursor-pointer"
            >
              {t('navTransparency')}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('diet')}
              className="hover:text-stone-900 dark:hover:text-white cursor-pointer"
            >
              {t('navDiet')}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('staff')}
              className="hover:text-stone-900 dark:hover:text-white cursor-pointer"
            >
              {t('navStaff')}
            </button>
            <span className="font-mono">
              {lang === 'hi' ? 'FSSAI: 12226026000482' : 'FSSAI Reg: 12226026000482'}
            </span>
          </div>
        </div>
      </footer>

      <CartDrawer
        onOrderPlaced={() => {
          setActiveView('track');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onGoStaff={() => setActiveView('staff')}
      />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <TrustBiteShell />
    </AppProvider>
  );
}
