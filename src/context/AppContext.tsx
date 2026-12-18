import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  AuthUser,
  CartItem,
  Dish,
  Lang,
  MenuCategory,
  OrderRecord,
  Theme,
  TransparencyData,
} from '../types';
import { translations } from '../i18n';

interface AppContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
  theme: Theme;
  setTheme: (th: Theme) => void;
  toggleTheme: () => void;
  authToken: string | null;
  user: AuthUser | null;
  setAuthSession: (token: string | null, user: AuthUser | null) => void;
  logout: () => void;
  categories: MenuCategory[];
  dishes: Dish[];
  transparency: TransparencyData | null;
  loadingData: boolean;
  refreshMenu: () => Promise<void>;
  refreshTransparency: () => Promise<void>;
  cart: CartItem[];
  addToCart: (dish: Dish) => void;
  updateCartQty: (dishId: number, qty: number) => void;
  clearCart: () => void;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  activeTrackedCode: string;
  setActiveTrackedCode: (code: string) => void;
  wsConnected: boolean;
  lastWsEvent: { type: string; payload: unknown; timestamp: string } | null;
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem('trustbite_lang');
    return saved === 'hi' ? 'hi' : 'en';
  });

  const [theme, setThemeState] = useState<Theme>(() => {
    const saved = localStorage.getItem('trustbite_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  // Session token kept strictly in JS/React memory (never in localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [transparency, setTransparency] = useState<TransparencyData | null>(null);
  const [loadingData, setLoadingData] = useState<boolean>(true);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState<boolean>(false);
  const [activeTrackedCode, setActiveTrackedCode] = useState<string>('TB-1042');
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [lastWsEvent, setLastWsEvent] = useState<{
    type: string;
    payload: unknown;
    timestamp: string;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('trustbite_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('trustbite_lang', lang);
    document.documentElement.lang = lang === 'hi' ? 'hi' : 'en';
  }, [lang]);

  const setLang = useCallback((l: Lang) => setLangState(l), []);
  const setTheme = useCallback((th: Theme) => setThemeState(th), []);
  const toggleTheme = useCallback(() => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark')), []);

  const t = useCallback(
    (key: string) => {
      return translations[lang][key] ?? translations.en[key] ?? key;
    },
    [lang]
  );

  const setAuthSession = useCallback((token: string | null, nextUser: AuthUser | null) => {
    setAuthToken(token);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
  }, []);

  const apiFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (authToken) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
      return fetch(url, { ...options, headers });
    },
    [authToken]
  );

  const refreshMenu = useCallback(async () => {
    try {
      const res = await apiFetch('/api/menu');
      if (res.ok) {
        const data = (await res.json()) as { categories: MenuCategory[]; dishes: Dish[] };
        setCategories(data.categories);
        setDishes(data.dishes);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [apiFetch]);

  const refreshTransparency = useCallback(async () => {
    try {
      const res = await apiFetch('/api/transparency');
      if (res.ok) {
        const data = (await res.json()) as TransparencyData;
        setTransparency(data);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [apiFetch]);

  useEffect(() => {
    let active = true;
    Promise.all([refreshMenu(), refreshTransparency()]).finally(() => {
      if (active) setLoadingData(false);
    });
    return () => {
      active = false;
    };
  }, [refreshMenu, refreshTransparency]);

  // Real WebSocket synchronization with auto-reconnect
  useEffect(() => {
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        if (!disposed) setWsConnected(true);
      };

      socket.onclose = () => {
        if (!disposed) {
          setWsConnected(false);
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            payload: unknown;
            timestamp: string;
          };
          setLastWsEvent(msg);

          if (msg.type === 'menu:updated') {
            void refreshMenu();
          } else if (
            msg.type === 'inventory:updated' ||
            msg.type === 'hygiene:updated' ||
            msg.type === 'safety:updated' ||
            msg.type === 'waste:updated' ||
            msg.type === 'feedback:updated'
          ) {
            void refreshTransparency();
            if (msg.type === 'inventory:updated') void refreshMenu();
          } else if (msg.type === 'order:created' || msg.type === 'order:updated') {
            const ord = msg.payload as OrderRecord;
            if (ord?.order_code && msg.type === 'order:created') {
              // Keep state reactive for listeners
            }
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [refreshMenu, refreshTransparency]);

  const addToCart = useCallback((dish: Dish) => {
    if (!dish.available) return;
    setCart((prev) => {
      const existing = prev.find((item) => item.dish.id === dish.id);
      if (existing) {
        return prev.map((item) =>
          item.dish.id === dish.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { dish, quantity: 1 }];
    });
  }, []);

  const updateCartQty = useCallback((dishId: number, qty: number) => {
    setCart((prev) => {
      if (qty <= 0) return prev.filter((item) => item.dish.id !== dishId);
      return prev.map((item) => (item.dish.id === dishId ? { ...item, quantity: qty } : item));
    });
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        t,
        theme,
        setTheme,
        toggleTheme,
        authToken,
        user,
        setAuthSession,
        logout,
        categories,
        dishes,
        transparency,
        loadingData,
        refreshMenu,
        refreshTransparency,
        cart,
        addToCart,
        updateCartQty,
        clearCart,
        cartOpen,
        setCartOpen,
        activeTrackedCode,
        setActiveTrackedCode,
        wsConnected,
        lastWsEvent,
        apiFetch,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
