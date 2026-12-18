import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  Plus,
  Recycle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Utensils,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AuthUser, OrderRecord, OrderStatus, StaffPermission } from '../types';
import { ImageUploadField } from './ImageUploadField';
import { FreshnessIndicator, VerificationStatusIndicator } from './StatusIndicators';

type StaffModule =
  | 'orders'
  | 'verify'
  | 'menu'
  | 'inventory'
  | 'hygiene'
  | 'safety'
  | 'waste'
  | 'feedback'
  | 'reports'
  | 'accounts';

interface StaffAccountRow {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: 'OWNER' | 'SUPERVISOR' | 'STAFF';
  staff_code?: string;
  permissions: StaffPermission[];
  active: boolean;
  created_at: string;
}

interface ReportsPayload {
  total_orders: number;
  total_revenue: number;
  today_revenue: number;
  daily_sales: Array<{ date: string; revenue: number }>;
  status_counts: Record<string, number>;
  top_dishes: Array<{
    dish_name_en: string;
    dish_name_hi: string;
    total_qty: number;
    total_sales: number;
  }>;
}

const ALL_PERMS: Array<{ id: StaffPermission; label: string }> = [
  { id: 'manage_orders', label: 'Orders' },
  { id: 'manage_menu', label: 'Menu & Recipes' },
  { id: 'manage_inventory', label: 'Inventory' },
  { id: 'manage_hygiene', label: 'Hygiene' },
  { id: 'manage_safety', label: 'Food Safety' },
  { id: 'manage_waste', label: 'Food Waste' },
  { id: 'manage_feedback', label: 'Feedback' },
  { id: 'view_reports', label: 'Reports' },
];

const QUANTITY_UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'plates', 'bowls', 'packets', 'servings'] as const;
const SERVING_UNITS = ['g', 'ml', 'pcs', 'bowl', 'plate'] as const;

function sanitizeDecimalDraft(val: string): string {
  const cleaned = val.replace(/[^0-9.]/g, '');
  const dotIdx = cleaned.indexOf('.');
  if (dotIdx === -1) return cleaned;
  return cleaned.slice(0, dotIdx + 1) + cleaned.slice(dotIdx + 1).replace(/\./g, '');
}

export function StaffPortal() {
  const {
    user,
    setAuthSession,
    logout,
    t,
    lang,
    theme,
    apiFetch,
    categories,
    dishes,
    transparency,
    refreshMenu,
    refreshTransparency,
    lastWsEvent,
    wsConnected,
  } = useApp();

  // Auth / First-run Owner Setup state
  const [authStatus, setAuthStatus] = useState<{
    hasOwner: boolean;
    envPasscodeConfigured: boolean;
  } | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [supIdInput, setSupIdInput] = useState('');
  const [supPassInput, setSupPassInput] = useState('');
  const [supAuthErr, setSupAuthErr] = useState('');
  const [supAuthLoading, setSupAuthLoading] = useState(false);
  const [claimName, setClaimName] = useState('Rajesh Gupta (Owner)');
  const [claimEmail, setClaimEmail] = useState('owner@trustbite.in');
  const [claimPhone, setClaimPhone] = useState('9829010001');
  const [claimPass, setClaimPass] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [activeMod, setActiveMod] = useState<StaffModule>('orders');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [rejectDraft, setRejectDraft] = useState<Record<number, string>>({});
  const [reports, setReports] = useState<ReportsPayload | null>(null);
  const [staffAccounts, setStaffAccounts] = useState<StaffAccountRow[]>([]);
  const [statusNote, setStatusNote] = useState('');

  // Menu Add form
  const [newDish, setNewDish] = useState({
    category_id: 1,
    name_en: '',
    name_hi: '',
    description_en: '',
    image_url: '',
    base_price: '120',
    packaging_charge: 12,
    cooking_method: 'Boiled',
    serving_qty: '250',
    serving_unit: 'g',
    calories: '280',
    protein_g: '10',
    carbs_g: 36,
    total_fat_g: 9,
    sugar_g: '3',
    sodium_mg: 420,
    fiber_g: 4,
  });

  // Inventory Add form & manual row editor state
  const [newIng, setNewIng] = useState({
    name_en: '',
    name_hi: '',
    unit: 'kg',
    custom_unit: '',
    stock_qty: '10',
    min_threshold: '3',
    purchase_date: new Date().toISOString().slice(0, 10),
    expiry_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    storage_condition_en: 'Dry Ventilated Rack',
    supplier_id: 1,
    photo_url: '',
  });
  const [ingEditDraft, setIngEditDraft] = useState<
    Record<number, { qty: string; unit: string }>
  >({});
  const [newSup, setNewSup] = useState({
    name: '',
    contact_phone: '',
    fssai_reg: '',
    location: '',
  });

  // Hygiene Add form
  const [newHyg, setNewHyg] = useState({
    area_key: 'cooking',
    area_name_en: 'Cooking Area',
    cleaning_status: 'Sanitized & Verified',
    temp_celsius: '',
    gps_coords: '',
    verification_source: 'RESTAURANT_RECORDED',
    verification_status: 'VERIFIED',
    inspector_notes_en: '',
    photo_url: '',
  });
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'detecting' | 'detected' | 'error'>('idle');
  const [gpsMessage, setGpsMessage] = useState('');
  const [newTemp, setNewTemp] = useState({
    unit_name_en: 'Dairy & Paneer Chiller #1',
    recorded_temp_c: 3.1,
    target_range: '1°C – 4°C',
  });

  // Safety Doc form
  const [newCert, setNewCert] = useState({
    title_en: '',
    doc_type: 'Water Quality Report',
    registration_number: '',
    issued_by: '',
    valid_until: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
    verification_source: 'RESTAURANT_UPLOADED',
    summary_en: '',
    photo_url: '',
  });

  // Waste form & manual row editor state
  const [newWaste, setNewWaste] = useState({
    item_name_en: '',
    category: 'PREPARED_LEFTOVER',
    quantity: '1.5',
    unit: 'kg',
    custom_unit: '',
    reason_en: 'Closing batch disposal (Zero-Reheat policy)',
    disposal_method_en: 'Municipal Organic Compost',
    photo_url: '',
  });
  const [wasteEditDraft, setWasteEditDraft] = useState<
    Record<number, { qty: string; unit: string }>
  >({});

  // Feedback reply/complaint resolution drafts
  const [replyDraft, setReplyDraft] = useState<Record<number, string>>({});
  const [compNoteDraft, setCompNoteDraft] = useState<Record<number, string>>({});

  // Staff creation form
  const [newStaff, setNewStaff] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    staff_code: '',
    role: 'STAFF' as 'STAFF' | 'SUPERVISOR',
    permissions: ['manage_orders', 'manage_hygiene'] as StaffPermission[],
  });
  const [staffCreateErr, setStaffCreateErr] = useState('');

  const isStaffUser =
    user && (user.role === 'OWNER' || user.role === 'SUPERVISOR' || user.role === 'STAFF');

  // Strict Supervisor isolation: regular STAFF can NEVER elevate to Supervisor Portal
  const isSupervisor = Boolean(
    user && (user.role === 'OWNER' || user.role === 'SUPERVISOR')
  );

  const hasPerm = useCallback(
    (p: StaffPermission) => {
      if (!user) return false;
      if (user.role === 'OWNER') return true;
      if (p === 'verify_records') return user.role === 'SUPERVISOR';
      return (user.role === 'STAFF' || user.role === 'SUPERVISOR') && user.permissions.includes(p);
    },
    [user]
  );

  useEffect(() => {
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((d) => setAuthStatus(d))
      .catch(() => {});
  }, []);

  const fetchStaffOrders = useCallback(async () => {
    if (!isStaffUser || !hasPerm('manage_orders')) return;
    const res = await apiFetch('/api/staff/orders');
    if (res.ok) {
      const data = (await res.json()) as { orders: OrderRecord[] };
      setOrders(data.orders);
    }
  }, [isStaffUser, hasPerm, apiFetch]);

  const fetchReports = useCallback(async () => {
    if (!isStaffUser || !hasPerm('view_reports')) return;
    const res = await apiFetch('/api/staff/reports');
    if (res.ok) {
      setReports((await res.json()) as ReportsPayload);
    }
  }, [isStaffUser, hasPerm, apiFetch]);

  const fetchStaffAccounts = useCallback(async () => {
    if (!user || user.role !== 'OWNER') return;
    const res = await apiFetch('/api/staff/users');
    if (res.ok) {
      const d = (await res.json()) as { users: StaffAccountRow[] };
      setStaffAccounts(d.users);
    }
  }, [user, apiFetch]);

  const detectBrowserGps = useCallback((): Promise<string> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        setGpsStatus('error');
        setGpsMessage('Auto-GPS unsupported by browser (manual editing disabled).');
        resolve('');
        return;
      }
      setGpsStatus('detecting');
      setGpsMessage('Auto-detecting live GPS...');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const formatted = `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(
            lng
          ).toFixed(4)}° ${lng >= 0 ? 'E' : 'W'}`;
          setNewHyg((h) => ({ ...h, gps_coords: formatted }));
          setGpsStatus('detected');
          setGpsMessage('Auto-detected');
          resolve(formatted);
        },
        () => {
          setGpsStatus('error');
          setGpsMessage('Allow location access to auto-detect GPS (manual edits disabled).');
          resolve('');
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    });
  }, []);

  useEffect(() => {
    if (isStaffUser) {
      void fetchStaffOrders();
      void fetchReports();
      void fetchStaffAccounts();
      if (activeMod === 'hygiene' || hasPerm('manage_hygiene')) {
        void detectBrowserGps();
      }
    }
  }, [isStaffUser, activeMod, hasPerm, fetchStaffOrders, fetchReports, fetchStaffAccounts, detectBrowserGps]);

  // Real-time WebSocket order queue sync!
  useEffect(() => {
    if (!isStaffUser || !lastWsEvent) return;
    if (lastWsEvent.type === 'order:created') {
      const incoming = lastWsEvent.payload as OrderRecord;
      if (incoming?.id) {
        setOrders((prev) => {
          if (prev.some((o) => o.id === incoming.id)) return prev;
          return [incoming, ...prev];
        });
        void fetchReports();
      }
    } else if (lastWsEvent.type === 'order:updated') {
      const updated = lastWsEvent.payload as OrderRecord;
      if (updated?.id) {
        setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
        void fetchReports();
      }
    }
  }, [isStaffUser, lastWsEvent, fetchReports]);

  const handleClaimOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr('');
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/claim-owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: claimName,
          email: claimEmail,
          phone: claimPhone,
          password: claimPass,
        }),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        setAuthErr(data.error || 'Setup failed.');
        return;
      }
      setAuthSession(data.token, data.user);
      setAuthStatus({ hasOwner: true, envPasscodeConfigured: false });
    } catch {
      setAuthErr('Network error.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr('');
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/staff/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPass }),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        setAuthErr(data.error || 'Invalid credentials.');
        return;
      }
      setAuthSession(data.token, data.user);
    } catch {
      setAuthErr('Network error.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSupervisorLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupAuthErr('');
    setSupAuthLoading(true);
    try {
      const res = await fetch('/api/auth/supervisor/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ supervisorId: supIdInput, password: supPassInput }),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        setSupAuthErr(data.error || 'Invalid Supervisor ID or password.');
        return;
      }
      setAuthSession(data.token, data.user);
      setSupPassInput('');
      setActiveMod('verify');
      setStatusNote(`Supervisor Portal unlocked (${data.user.staff_code || data.user.name}).`);
    } catch {
      setSupAuthErr('Network error.');
    } finally {
      setSupAuthLoading(false);
    }
  };

  const chartTextColor = theme === 'dark' ? '#D6D3D1' : '#44403C';
  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';

  const dailySalesChart = useMemo(() => {
    const rows = reports?.daily_sales ?? [];
    return {
      labels: rows.map((r) => r.date),
      datasets: [
        {
          label: 'Revenue (₹)',
          data: rows.map((r) => r.revenue),
          backgroundColor: '#C2410C',
          borderRadius: 6,
        },
      ],
    };
  }, [reports]);

  const orderStatusChart = useMemo(() => {
    const counts = reports?.status_counts ?? {};
    const keys = Object.keys(counts);
    return {
      labels: keys,
      datasets: [
        {
          data: keys.map((k) => counts[k]),
          backgroundColor: ['#D97706', '#0284C7', '#EA580C', '#16A34A', '#15803D', '#DC2626'],
          borderWidth: 0,
        },
      ],
    };
  }, [reports]);

  const [loginMode, setLoginMode] = useState<'auto' | 'staff' | 'supervisor' | 'claim'>('auto');

  // If not logged in as Owner/Staff, show loading, First-Run Owner Setup, Staff Login, or Supervisor Portal Login
  if (!isStaffUser) {
    if (!authStatus) {
      return (
        <section className="max-w-lg mx-auto px-4 py-14">
          <div className="p-8 rounded-2xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 text-center text-sm text-stone-500">
            Checking staff portal status...
          </div>
        </section>
      );
    }

    const resolvedMode: 'claim' | 'staff' | 'supervisor' =
      loginMode === 'auto' ? (!authStatus.hasOwner ? 'claim' : 'staff') : loginMode;

    return (
      <section className="max-w-lg mx-auto px-4 py-14">
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-orange-700 dark:text-orange-400">
              {resolvedMode === 'supervisor' ? (
                <ShieldCheck className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>
                {resolvedMode === 'claim'
                  ? 'First-Run Owner Setup'
                  : resolvedMode === 'supervisor'
                  ? 'Restricted Supervisor Portal (ID & Password)'
                  : 'Staff & Owner Login'}
              </span>
            </div>
            <h2 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">
              {resolvedMode === 'supervisor' ? t('staffVerify') : t('staffPortalTitle')}
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              {resolvedMode === 'claim'
                ? 'No owner account exists yet. Choose your own Owner password below (no preset password needed). Once inside, open "Staff & Permissions" to create Staff and Supervisor IDs.'
                : resolvedMode === 'supervisor'
                ? 'Supervisor Portal cannot be accessed by other staff. Enter your Supervisor ID (e.g. SUP-101) and password.'
                : 'Sign in with your Owner or Staff email & password.'}
            </p>
          </div>

          <div className={`grid ${!authStatus.hasOwner ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 rounded-lg bg-stone-100 dark:bg-stone-900 text-xs font-medium`}>
            {!authStatus.hasOwner && (
              <button
                type="button"
                onClick={() => {
                  setLoginMode('claim');
                  setAuthErr('');
                  setSupAuthErr('');
                }}
                className={`py-1.5 px-2 rounded-md cursor-pointer ${
                  resolvedMode === 'claim'
                    ? 'bg-white dark:bg-[#171A21] text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                First-Run Setup
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setLoginMode('staff');
                setAuthErr('');
                setSupAuthErr('');
              }}
              className={`py-1.5 px-2 rounded-md cursor-pointer ${
                resolvedMode === 'staff'
                  ? 'bg-white dark:bg-[#171A21] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Staff / Owner
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginMode('supervisor');
                setAuthErr('');
                setSupAuthErr('');
              }}
              className={`py-1.5 px-2 rounded-md cursor-pointer inline-flex items-center justify-center gap-1 ${
                resolvedMode === 'supervisor'
                  ? 'bg-white dark:bg-[#171A21] text-orange-700 dark:text-orange-400 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              <Lock className="w-3 h-3" />
              <span>Supervisor Portal</span>
            </button>
          </div>

          {user?.role === 'CUSTOMER' && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
              <span>Signed in as Customer ({user.email}).</span>
              <button
                type="button"
                onClick={logout}
                className="font-semibold underline cursor-pointer"
              >
                Switch Account
              </button>
            </div>
          )}

          {resolvedMode === 'claim' ? (
            <form onSubmit={handleClaimOwner} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Owner Name
                </label>
                <input
                  required
                  type="text"
                  value={claimName}
                  onChange={(e) => setClaimName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Owner Email
                </label>
                <input
                  required
                  type="email"
                  value={claimEmail}
                  onChange={(e) => setClaimEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={claimPhone}
                  onChange={(e) => setClaimPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Choose Owner Password (min 6 chars)
                </label>
                <input
                  required
                  minLength={6}
                  type="password"
                  value={claimPass}
                  onChange={(e) => setClaimPass(e.target.value)}
                  placeholder="Create a secure password"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              {authErr && <p className="text-xs font-medium text-red-600">{authErr}</p>}
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-lg bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 text-white text-sm font-semibold cursor-pointer"
              >
                {authLoading ? 'Creating Owner Account...' : 'Claim Owner Access & Enter'}
              </button>
            </form>
          ) : resolvedMode === 'supervisor' ? (
            <form onSubmit={handleSupervisorLogin} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Supervisor ID (e.g. SUP-101)
                </label>
                <input
                  required
                  type="text"
                  value={supIdInput}
                  onChange={(e) => setSupIdInput(e.target.value)}
                  placeholder="SUP-101"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Supervisor Password
                </label>
                <input
                  required
                  type="password"
                  value={supPassInput}
                  onChange={(e) => setSupPassInput(e.target.value)}
                  placeholder="Enter Supervisor password"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              {supAuthErr && <p className="text-xs font-medium text-red-600">{supAuthErr}</p>}
              <button
                type="submit"
                disabled={supAuthLoading}
                className="w-full py-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-orange-600 dark:hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
              >
                {supAuthLoading ? 'Verifying Supervisor ID...' : 'Enter Supervisor Portal'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleStaffLogin} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Staff / Owner Email
                </label>
                <input
                  required={!authStatus?.envPasscodeConfigured}
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="owner@trustbite.in"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Password
                </label>
                <input
                  required
                  type="password"
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              {authErr && <p className="text-xs font-medium text-red-600">{authErr}</p>}
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-lg bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 text-white text-sm font-semibold cursor-pointer"
              >
                {authLoading ? 'Verifying...' : 'Sign In to Staff Dashboard'}
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  // Staff Action Handlers
  const updateOrderStatus = async (orderId: number, status: OrderStatus) => {
    const reason = rejectDraft[orderId] || 'Unavailable at this time';
    const res = await apiFetch(`/api/staff/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, rejection_reason: reason }),
    });
    if (res.ok) {
      setStatusNote(`Order updated to ${status}`);
      await fetchStaffOrders();
      await fetchReports();
    }
  };

  const handleAddDish = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number(newDish.base_price);
    const parsedServingQty = Number(newDish.serving_qty) || 250;
    const isMassOrVol = newDish.serving_unit === 'g' || newDish.serving_unit === 'ml';
    const res = await apiFetch('/api/staff/dishes', {
      method: 'POST',
      body: JSON.stringify({
        category_id: newDish.category_id,
        name_en: newDish.name_en,
        name_hi: newDish.name_hi,
        description_en: newDish.description_en,
        image_url: newDish.image_url,
        base_price: parsedPrice,
        packaging_charge: newDish.packaging_charge,
        cooking_method: newDish.cooking_method,
        serving_weight_g: isMassOrVol ? parsedServingQty : 250,
        pieces_per_serving: `${parsedServingQty} ${newDish.serving_unit}`,
        standardized_serving_label: `1 portion (${parsedServingQty} ${newDish.serving_unit})`,
        calories: Number(newDish.calories) || 0,
        protein_g: Number(newDish.protein_g) || 0,
        carbs_g: newDish.carbs_g,
        total_fat_g: newDish.total_fat_g,
        sugar_g: Number(newDish.sugar_g) || 0,
        sodium_mg: newDish.sodium_mg,
        fiber_g: newDish.fiber_g,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { image_verified?: boolean };
      setNewDish((d) => ({ ...d, name_en: '', name_hi: '', description_en: '', image_url: '' }));
      setStatusNote(
        data.image_verified === false
          ? 'Dish added. Uploaded photo is awaiting Supervisor verification.'
          : 'New dish added to live menu.'
      );
      await refreshMenu();
    }
  };

  const uploadDishPhoto = async (dishId: number, url: string) => {
    if (!url) return;
    const res = await apiFetch(`/api/staff/dishes/${dishId}`, {
      method: 'PATCH',
      body: JSON.stringify({ image_url: url }),
    });
    if (res.ok) {
      setStatusNote(
        isSupervisor
          ? 'Dish photo updated & verified.'
          : 'Dish photo uploaded. Pending Supervisor verification.'
      );
      await refreshMenu();
    }
  };

  const toggleDishAvailable = async (dishId: number, current: boolean) => {
    await apiFetch(`/api/staff/dishes/${dishId}`, {
      method: 'PATCH',
      body: JSON.stringify({ available: !current }),
    });
    await refreshMenu();
  };

  const deleteDish = async (dishId: number) => {
    await apiFetch(`/api/staff/dishes/${dishId}`, { method: 'DELETE' });
    await refreshMenu();
  };

  const handleAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedUnit =
      newIng.unit === 'CUSTOM' ? newIng.custom_unit.trim() || 'kg' : newIng.unit;
    const parsedQty = Number(newIng.stock_qty);
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      setStatusNote('Please enter a valid stock quantity.');
      return;
    }
    const res = await apiFetch('/api/staff/ingredients', {
      method: 'POST',
      body: JSON.stringify({
        name_en: newIng.name_en,
        name_hi: newIng.name_hi,
        unit: resolvedUnit,
        stock_qty: parsedQty,
        min_threshold: Number(newIng.min_threshold) || 3,
        purchase_date: newIng.purchase_date,
        expiry_date: newIng.expiry_date,
        storage_condition_en: newIng.storage_condition_en,
        supplier_id: newIng.supplier_id,
        photo_url: newIng.photo_url,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { verification_status?: string };
      setNewIng((prev) => ({ ...prev, name_en: '', name_hi: '', photo_url: '' }));
      setStatusNote(
        data.verification_status === 'PENDING'
          ? 'Stock batch submitted for Supervisor verification.'
          : 'Ingredient batch logged & verified.'
      );
      await refreshTransparency();
    }
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/staff/suppliers', {
      method: 'POST',
      body: JSON.stringify(newSup),
    });
    if (res.ok) {
      setNewSup({ name: '', contact_phone: '', fssai_reg: '', location: '' });
      setStatusNote('Supplier added.');
      await refreshTransparency();
    }
  };

  const adjustIngredientStock = async (id: number, nextStock: number, nextUnit?: string) => {
    const res = await apiFetch(`/api/staff/ingredients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        stock_qty: Math.max(0, nextStock),
        ...(nextUnit ? { unit: nextUnit } : {}),
      }),
    });
    if (res.ok) {
      setIngEditDraft((d) => {
        const copy = { ...d };
        delete copy[id];
        return copy;
      });
      setStatusNote(
        isSupervisor
          ? 'Stock quantity & unit updated.'
          : 'Stock adjustment submitted for Supervisor verification.'
      );
    }
    await refreshTransparency();
  };

  const uploadIngredientPhoto = async (id: number, url: string) => {
    if (!url) return;
    const res = await apiFetch(`/api/staff/ingredients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ photo_url: url }),
    });
    if (res.ok) {
      setStatusNote(
        isSupervisor
          ? 'Stock batch photo updated & verified.'
          : 'Stock photo uploaded. Pending Supervisor verification.'
      );
      await refreshTransparency();
    }
  };

  const handleAddHygiene = async (e: React.FormEvent) => {
    e.preventDefault();
    let coords = newHyg.gps_coords;
    if (!coords) {
      coords = await detectBrowserGps();
    }
    const res = await apiFetch('/api/staff/hygiene', {
      method: 'POST',
      body: JSON.stringify({
        ...newHyg,
        gps_coords: coords || 'Auto-GPS Unavailable',
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { verification_status?: string };
      setNewHyg((h) => ({ ...h, inspector_notes_en: '', photo_url: '' }));
      setStatusNote(
        data.verification_status === 'PENDING'
          ? 'Hygiene log submitted. Pending Supervisor verification.'
          : 'Hygiene log recorded & verified.'
      );
      await refreshTransparency();
    }
  };

  const handleAddTemp = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/staff/temperature', {
      method: 'POST',
      body: JSON.stringify(newTemp),
    });
    if (res.ok) {
      const data = (await res.json()) as { status?: string };
      setStatusNote(
        data.status === 'PENDING'
          ? 'Temperature reading logged. Pending Supervisor verification.'
          : 'Temperature reading logged & verified.'
      );
      await refreshTransparency();
    }
  };

  const handleAddCert = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/staff/certifications', {
      method: 'POST',
      body: JSON.stringify(newCert),
    });
    if (res.ok) {
      const data = (await res.json()) as { verification_status?: string };
      setNewCert((c) => ({
        ...c,
        title_en: '',
        registration_number: '',
        summary_en: '',
        photo_url: '',
      }));
      setStatusNote(
        data.verification_status === 'PENDING'
          ? 'Certificate uploaded. Pending Supervisor verification.'
          : 'Safety certificate verified & published.'
      );
      await refreshTransparency();
    }
  };

  const handleAddWaste = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedUnit =
      newWaste.unit === 'CUSTOM' ? newWaste.custom_unit.trim() || 'kg' : newWaste.unit;
    const parsedQty = Number(newWaste.quantity);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setStatusNote('Please enter a positive wastage quantity.');
      return;
    }
    const res = await apiFetch('/api/staff/wastage', {
      method: 'POST',
      body: JSON.stringify({
        item_name_en: newWaste.item_name_en,
        category: newWaste.category,
        quantity: parsedQty,
        unit: resolvedUnit,
        reason_en: newWaste.reason_en,
        disposal_method_en: newWaste.disposal_method_en,
        photo_url: newWaste.photo_url,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { verification_status?: string };
      setNewWaste((w) => ({ ...w, item_name_en: '', photo_url: '' }));
      setStatusNote(
        data.verification_status === 'PENDING'
          ? 'Disposal log recorded. Pending Supervisor verification.'
          : 'Food waste entry verified & logged.'
      );
      await refreshTransparency();
    }
  };

  const saveWasteQuantityEdit = async (id: number, qtyStr: string, unit: string) => {
    const parsedQty = Number(qtyStr);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setStatusNote('Please enter a positive quantity.');
      return;
    }
    const res = await apiFetch(`/api/staff/wastage/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: parsedQty, unit: unit.trim() || 'kg' }),
    });
    if (res.ok) {
      setWasteEditDraft((d) => {
        const copy = { ...d };
        delete copy[id];
        return copy;
      });
      setStatusNote(
        isSupervisor
          ? 'Wastage quantity & unit updated.'
          : 'Wastage edit submitted for Supervisor verification.'
      );
      await refreshTransparency();
    }
  };

  // Supervisor Verification & Image Removal Action Handlers (require SUPERVISOR/OWNER)
  const removeRecordPhoto = async (
    kind: 'hygiene' | 'dish' | 'ingredient' | 'wastage' | 'certification',
    id: number
  ) => {
    const res = await apiFetch(`/api/staff/photo/${kind}/${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setStatusNote('Image removed by Supervisor. Slot now displays "yet to be upload today\'s image".');
      if (kind === 'dish') {
        await refreshMenu();
      } else {
        await refreshTransparency();
      }
    }
  };

  const verifyDishImage = async (dishId: number, verified: boolean) => {
    const res = await apiFetch(`/api/staff/verify/dish-image/${dishId}`, {
      method: 'PATCH',
      body: JSON.stringify({ verified }),
    });
    if (res.ok) {
      setStatusNote(verified ? 'Dish photo verified by Supervisor.' : 'Dish photo kept unverified.');
      await refreshMenu();
    }
  };

  const verifyIngredient = async (id: number, status: 'VERIFIED' | 'REJECTED') => {
    const res = await apiFetch(`/api/staff/verify/ingredient/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setStatusNote(`Ingredient batch marked ${status}.`);
      await refreshTransparency();
    }
  };

  const verifyWastage = async (id: number, status: 'VERIFIED' | 'REJECTED') => {
    const res = await apiFetch(`/api/staff/verify/wastage/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setStatusNote(`Disposal record marked ${status}.`);
      await refreshTransparency();
    }
  };

  const verifyHygiene = async (id: number, verification_status: 'VERIFIED' | 'REJECTED' | 'PENDING' | 'OVERDUE') => {
    const res = await apiFetch(`/api/staff/hygiene/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ verification_status }),
    });
    if (res.ok) {
      setStatusNote(`Hygiene record updated to ${verification_status}.`);
      await refreshTransparency();
    }
  };

  const verifyCleaning = async (id: number, status: 'VERIFIED' | 'PENDING' | 'OVERDUE') => {
    const res = await apiFetch(`/api/staff/cleaning/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setStatusNote(`Cleaning checklist marked ${status}.`);
      await refreshTransparency();
    }
  };

  const verifyTemperature = async (id: number, status: 'VERIFIED' | 'OVERDUE') => {
    const res = await apiFetch(`/api/staff/verify/temperature/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setStatusNote(`Temperature log marked ${status}.`);
      await refreshTransparency();
    }
  };

  const verifyCertification = async (id: number, status: 'VERIFIED' | 'REJECTED' | 'OVERDUE') => {
    const res = await apiFetch(`/api/staff/verify/certification/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setStatusNote(`Certificate marked ${status}.`);
      await refreshTransparency();
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffCreateErr('');
    const res = await apiFetch('/api/staff/users', {
      method: 'POST',
      body: JSON.stringify(newStaff),
    });
    const payload = (await res.json()) as { id?: number; staff_code?: string; error?: string };
    if (!res.ok) {
      setStaffCreateErr(payload.error || 'Could not create account.');
      return;
    }
    setNewStaff({
      name: '',
      email: '',
      phone: '',
      password: '',
      staff_code: '',
      role: 'STAFF',
      permissions: ['manage_orders'],
    });
    setStatusNote(
      payload.staff_code
        ? `Supervisor account created with Supervisor ID: ${payload.staff_code}`
        : 'Staff account created.'
    );
    await fetchStaffAccounts();
  };

  const toggleStaffPerm = async (account: StaffAccountRow, perm: StaffPermission) => {
    const next = account.permissions.includes(perm)
      ? account.permissions.filter((p) => p !== perm)
      : [...account.permissions, perm];
    await apiFetch(`/api/staff/users/${account.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ permissions: next }),
    });
    await fetchStaffAccounts();
  };

  const changeStaffRole = async (account: StaffAccountRow, nextRole: 'STAFF' | 'SUPERVISOR') => {
    await apiFetch(`/api/staff/users/${account.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: nextRole }),
    });
    setStatusNote(`${account.name} updated to ${nextRole}.`);
    await fetchStaffAccounts();
  };

  const toggleStaffActive = async (account: StaffAccountRow) => {
    await apiFetch(`/api/staff/users/${account.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !account.active }),
    });
    await fetchStaffAccounts();
  };

  const pendingDishPhotos = dishes.filter((d) => d.image_verified === false);
  const pendingIngredients =
    transparency?.ingredients.filter((i) => i.verification_status === 'PENDING') ?? [];
  const pendingWaste =
    transparency?.foodWastage.filter((w) => w.verification_status === 'PENDING') ?? [];
  const pendingHygiene =
    transparency?.hygieneRecords.filter((h) => h.verification_status === 'PENDING') ?? [];
  const pendingCleaning =
    transparency?.cleaningChecklists.filter((c) => c.status === 'PENDING') ?? [];
  const pendingTemps =
    transparency?.temperatureLogs.filter((tl) => tl.status === 'PENDING') ?? [];
  const pendingCerts =
    transparency?.certifications.filter((c) => c.verification_status === 'PENDING') ?? [];

  const pendingVerificationCount =
    pendingDishPhotos.length +
    pendingIngredients.length +
    pendingWaste.length +
    pendingHygiene.length +
    pendingCleaning.length +
    pendingTemps.length +
    pendingCerts.length;

  const sidebarItems: Array<{
    id: StaffModule;
    label: string;
    icon: typeof ClipboardList;
    allowed: boolean;
    locked?: boolean;
    count?: number;
  }> = [
    { id: 'orders', label: t('staffOrders'), icon: ClipboardList, allowed: hasPerm('manage_orders') },
    {
      id: 'verify',
      label: t('staffVerify'),
      icon: isSupervisor ? ShieldCheck : Lock,
      allowed: true,
      locked: !isSupervisor,
      count: isSupervisor ? pendingVerificationCount : undefined,
    },
    { id: 'menu', label: t('staffMenu'), icon: Utensils, allowed: hasPerm('manage_menu') },
    { id: 'inventory', label: t('staffInventory'), icon: Package, allowed: hasPerm('manage_inventory') },
    { id: 'hygiene', label: t('staffHygiene'), icon: Sparkles, allowed: hasPerm('manage_hygiene') },
    { id: 'safety', label: t('staffSafety'), icon: Award, allowed: hasPerm('manage_safety') },
    { id: 'waste', label: t('staffWaste'), icon: Recycle, allowed: hasPerm('manage_waste') },
    { id: 'feedback', label: t('staffFeedback'), icon: MessageSquare, allowed: hasPerm('manage_feedback') },
    { id: 'reports', label: t('staffReports'), icon: BarChart3, allowed: hasPerm('view_reports') },
    { id: 'accounts', label: t('staffAccounts'), icon: Users, allowed: user.role === 'OWNER' },
  ];

  const allowedModules = sidebarItems.filter((s) => s.allowed);
  const resolvedActiveMod = allowedModules.some((m) => m.id === activeMod)
    ? activeMod
    : allowedModules[0]?.id || 'orders';

  const lowStockAlerts = transparency?.ingredients.filter((i) => i.low_stock) ?? [];
  const expiryAlerts =
    transparency?.ingredients.filter(
      (i) => i.freshness_status === 'Nearing Expiry' || i.freshness_status === 'Expired'
    ) ?? [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Sidebar Navigation (240px) */}
        <aside className="w-full lg:w-64 shrink-0 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 p-4 space-y-4">
          <div className="pb-3 border-b border-stone-200 dark:border-stone-800">
            <div className="text-xs font-semibold text-orange-700 dark:text-orange-400">
              {user.role}
              {user.staff_code ? ` · ${user.staff_code}` : ''}
            </div>
            <div className="font-display text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
              {user.name}
            </div>
            <div className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 mt-1">
              <span className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-600' : 'bg-amber-500'}`} />
              <span>{wsConnected ? 'Live Orders Connected' : 'Connecting...'}</span>
            </div>
          </div>

          <nav className="space-y-1">
            {allowedModules.map((item) => {
              const Icon = item.icon;
              const active = resolvedActiveMod === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveMod(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? 'bg-orange-700 dark:bg-orange-600 text-white'
                      : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span
                      className={`font-mono text-[11px] font-bold tabular-nums ${
                        active ? 'text-white' : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {statusNote && (
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-[11px] text-emerald-800 dark:text-emerald-300">
              {statusNote}
            </div>
          )}
        </aside>

        {/* Main Content Viewport */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          {/* MODULE A: LIVE ORDERS */}
          {resolvedActiveMod === 'orders' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100">
                  {t('staffOrders')}
                </h2>
                <span className="text-xs font-mono text-stone-500">
                  {orders.length} orders total
                </span>
              </div>

              {orders.length === 0 ? (
                <div className="p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] text-center text-sm text-stone-500">
                  No orders received yet. Place an order from the Customer Menu to see it appear live.
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-base font-bold text-stone-900 dark:text-stone-100">
                              {ord.order_code}
                            </span>
                            <span className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                              {t(`status${ord.status}`)}
                            </span>
                          </div>
                          <div className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                            {ord.customer_name} · {ord.customer_phone} · {ord.order_type} (
                            {ord.table_or_address})
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="font-mono text-base font-bold tabular-nums text-stone-900 dark:text-stone-100">
                            ₹{ord.total_amount.toFixed(2)}
                          </div>
                          <div className="text-[11px] text-stone-500">{ord.created_at}</div>
                        </div>
                      </div>

                      <div className="text-xs text-stone-700 dark:text-stone-300 bg-stone-50 dark:bg-stone-900/60 p-3 rounded-lg">
                        {ord.items.map((it) => `${it.quantity}× ${it.dish_name_en}`).join(' · ')}
                        {ord.notes && (
                          <div className="mt-1 text-amber-700 dark:text-amber-400">
                            Note: {ord.notes}
                          </div>
                        )}
                      </div>

                      {ord.status !== 'COMPLETED' && ord.status !== 'REJECTED' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {ord.status === 'PLACED' && (
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(ord.id, 'CONFIRMED')}
                              className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer"
                            >
                              Accept & Confirm
                            </button>
                          )}
                          {(ord.status === 'PLACED' || ord.status === 'CONFIRMED') && (
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(ord.id, 'PREPARING')}
                              className="px-3 py-1.5 rounded-lg bg-orange-700 hover:bg-orange-800 text-white text-xs font-semibold cursor-pointer"
                            >
                              Mark Preparing
                            </button>
                          )}
                          {(ord.status === 'CONFIRMED' || ord.status === 'PREPARING') && (
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(ord.id, 'READY')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                            >
                              Mark Ready
                            </button>
                          )}
                          {ord.status === 'READY' && (
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(ord.id, 'COMPLETED')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold cursor-pointer"
                            >
                              Complete Order
                            </button>
                          )}

                          <div className="flex items-center gap-1.5 ml-auto">
                            <input
                              type="text"
                              placeholder="Reject reason..."
                              value={rejectDraft[ord.id] || ''}
                              onChange={(e) =>
                                setRejectDraft((d) => ({ ...d, [ord.id]: e.target.value }))
                              }
                              className="px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 w-36"
                            />
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(ord.id, 'REJECTED')}
                              className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MODULE B: MENU MANAGEMENT */}
          {resolvedActiveMod === 'menu' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddDish}
                className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-4"
              >
                <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                  Add New Dish & Nutrition Profile
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <select
                    value={newDish.category_id}
                    onChange={(e) =>
                      setNewDish((d) => ({ ...d, category_id: Number(e.target.value) }))
                    }
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_en}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    type="text"
                    placeholder="Dish Name (English)"
                    value={newDish.name_en}
                    onChange={(e) => setNewDish((d) => ({ ...d, name_en: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <input
                    type="text"
                    placeholder="व्यंजन का नाम (Hindi)"
                    value={newDish.name_hi}
                    onChange={(e) => setNewDish((d) => ({ ...d, name_hi: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <input
                    required
                    type="text"
                    inputMode="decimal"
                    placeholder="Base Price (₹)"
                    value={newDish.base_price}
                    onChange={(e) =>
                      setNewDish((d) => ({ ...d, base_price: sanitizeDecimalDraft(e.target.value) }))
                    }
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Serving Qty"
                      value={newDish.serving_qty}
                      onChange={(e) =>
                        setNewDish((d) => ({
                          ...d,
                          serving_qty: sanitizeDecimalDraft(e.target.value),
                        }))
                      }
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    />
                    <select
                      aria-label="Serving unit"
                      value={newDish.serving_unit}
                      onChange={(e) =>
                        setNewDish((d) => ({ ...d, serving_unit: e.target.value }))
                      }
                      className="w-24 px-2 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    >
                      {SERVING_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <select
                    value={newDish.cooking_method}
                    onChange={(e) => setNewDish((d) => ({ ...d, cooking_method: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  >
                    {['Boiled', 'Steamed', 'Roasted', 'Grilled', 'Fried', 'Raw/Chilled'].map(
                      (m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      )
                    )}
                  </select>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Calories (kcal)"
                    value={newDish.calories}
                    onChange={(e) =>
                      setNewDish((d) => ({ ...d, calories: sanitizeDecimalDraft(e.target.value) }))
                    }
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Protein (g)"
                    value={newDish.protein_g}
                    onChange={(e) =>
                      setNewDish((d) => ({ ...d, protein_g: sanitizeDecimalDraft(e.target.value) }))
                    }
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Sugar (g)"
                    value={newDish.sugar_g}
                    onChange={(e) =>
                      setNewDish((d) => ({ ...d, sugar_g: sanitizeDecimalDraft(e.target.value) }))
                    }
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Short description..."
                  value={newDish.description_en}
                  onChange={(e) => setNewDish((d) => ({ ...d, description_en: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
                <ImageUploadField
                  label="Dish Live Camera Photo (Uploaded by staff requires Supervisor verification)"
                  value={newDish.image_url}
                  onChange={(url) => setNewDish((d) => ({ ...d, image_url: url }))}
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-700 hover:bg-orange-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Dish to Menu
                </button>
              </form>

              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60">
                      <th className="py-3 px-4 font-semibold">Dish</th>
                      <th className="py-3 px-4 font-semibold">Photo & Verification</th>
                      <th className="py-3 px-4 font-semibold">Price</th>
                      <th className="py-3 px-4 font-semibold">Serving</th>
                      <th className="py-3 px-4 font-semibold">Availability</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                    {dishes.map((d) => (
                      <tr key={d.id}>
                        <td className="py-3 px-4 font-medium text-stone-900 dark:text-stone-100">
                          <div>{lang === 'hi' ? d.name_hi : d.name_en}</div>
                          <div className="text-[11px] font-mono tabular-nums text-stone-500">
                            {d.calories} kcal · {d.protein_g}g P
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            {d.image_url ? (
                              <img
                                src={d.image_url}
                                alt={d.name_en}
                                className="w-10 h-10 rounded-md object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 flex items-center justify-center text-[9px] text-stone-400 text-center px-1 shrink-0">
                                Blank
                              </div>
                            )}
                            <div className="space-y-1">
                              <ImageUploadField
                                compact
                                label="Capture Photo"
                                value={d.image_url}
                                onChange={(url) => void uploadDishPhoto(d.id, url)}
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <VerificationStatusIndicator
                                  status={d.image_verified === false ? 'PENDING' : 'VERIFIED'}
                                />
                                {d.image_expired && (
                                  <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                                    Expired (&gt; 1 day)
                                  </span>
                                )}
                                {d.image_verified === false && isSupervisor && (
                                  <button
                                    type="button"
                                    onClick={() => void verifyDishImage(d.id, true)}
                                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 underline cursor-pointer"
                                  >
                                    Verify Photo
                                  </button>
                                )}
                                {d.image_url && isSupervisor && (
                                  <button
                                    type="button"
                                    onClick={() => void removeRecordPhoto('dish', d.id)}
                                    className="text-[11px] font-semibold text-red-600 dark:text-red-400 underline cursor-pointer"
                                  >
                                    Remove Image
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">₹{d.base_price}</td>
                        <td className="py-3 px-4 font-mono tabular-nums">{d.serving_weight_g}g</td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => toggleDishAvailable(d.id, d.available)}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                              d.available
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                            }`}
                          >
                            {d.available ? 'Available' : 'Marked Sold Out'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => deleteDish(d.id)}
                            aria-label="Delete dish"
                            className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* MODULE C: INVENTORY & SUPPLIERS */}
          {resolvedActiveMod === 'inventory' && (
            <div className="space-y-6">
              {(lowStockAlerts.length > 0 || expiryAlerts.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/20 space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4" />
                      Expiry Alerts ({expiryAlerts.length})
                    </div>
                    {expiryAlerts.map((i) => (
                      <div key={i.id} className="text-amber-900 dark:text-amber-200">
                        {i.name_en} — {i.freshness_status} ({i.expiry_date})
                      </div>
                    ))}
                  </div>
                  <div className="p-4 rounded-xl border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/20 space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-red-800 dark:text-red-300">
                      <ShieldAlert className="w-4 h-4" />
                      Low Stock Alerts ({lowStockAlerts.length})
                    </div>
                    {lowStockAlerts.length === 0 ? (
                      <div className="text-stone-600 dark:text-stone-400">All stocks above minimum threshold.</div>
                    ) : (
                      lowStockAlerts.map((i) => (
                        <div key={i.id} className="text-red-900 dark:text-red-200">
                          {i.name_en} — {i.stock_qty} {i.unit} left (min {i.min_threshold})
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <form
                  onSubmit={handleAddIngredient}
                  className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3 text-xs"
                >
                  <h3 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100">
                    Record New Ingredient Batch
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      required
                      placeholder="Ingredient (English)"
                      value={newIng.name_en}
                      onChange={(e) => setNewIng((p) => ({ ...p, name_en: e.target.value }))}
                      className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    />
                    <input
                      placeholder="सामग्री (Hindi)"
                      value={newIng.name_hi}
                      onChange={(e) => setNewIng((p) => ({ ...p, name_hi: e.target.value }))}
                      className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    />
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-0.5">Quantity</label>
                      <input
                        required
                        type="text"
                        inputMode="decimal"
                        placeholder="Enter qty manually"
                        value={newIng.stock_qty}
                        onChange={(e) =>
                          setNewIng((p) => ({
                            ...p,
                            stock_qty: sanitizeDecimalDraft(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-0.5">Unit</label>
                      <select
                        value={newIng.unit}
                        onChange={(e) => setNewIng((p) => ({ ...p, unit: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                      >
                        {QUANTITY_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                        <option value="CUSTOM">Custom unit...</option>
                      </select>
                      {newIng.unit === 'CUSTOM' && (
                        <input
                          required
                          placeholder="Custom unit"
                          value={newIng.custom_unit}
                          onChange={(e) =>
                            setNewIng((p) => ({ ...p, custom_unit: e.target.value }))
                          }
                          className="mt-1.5 w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-0.5">Purchase Date</label>
                      <input
                        type="date"
                        value={newIng.purchase_date}
                        onChange={(e) =>
                          setNewIng((p) => ({ ...p, purchase_date: e.target.value }))
                        }
                        className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-0.5">Expiry Date</label>
                      <input
                        type="date"
                        value={newIng.expiry_date}
                        onChange={(e) => setNewIng((p) => ({ ...p, expiry_date: e.target.value }))}
                        className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                      />
                    </div>
                  </div>
                  <select
                    value={newIng.supplier_id}
                    onChange={(e) =>
                      setNewIng((p) => ({ ...p, supplier_id: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  >
                    {transparency?.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.location})
                      </option>
                    ))}
                  </select>
                  <ImageUploadField
                    label="Capture Stock / Batch Live Photo (optional)"
                    value={newIng.photo_url}
                    onChange={(url) => setNewIng((p) => ({ ...p, photo_url: url }))}
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-orange-700 text-white font-semibold cursor-pointer"
                  >
                    Save Ingredient Batch
                  </button>
                </form>

                <form
                  onSubmit={handleAddSupplier}
                  className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3 text-xs"
                >
                  <h3 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100">
                    Register Verified Supplier
                  </h3>
                  <input
                    required
                    placeholder="Supplier Business Name"
                    value={newSup.name}
                    onChange={(e) => setNewSup((s) => ({ ...s, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      required
                      placeholder="Location / Mandi"
                      value={newSup.location}
                      onChange={(e) => setNewSup((s) => ({ ...s, location: e.target.value }))}
                      className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    />
                    <input
                      placeholder="Contact Phone"
                      value={newSup.contact_phone}
                      onChange={(e) => setNewSup((s) => ({ ...s, contact_phone: e.target.value }))}
                      className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    />
                  </div>
                  <input
                    placeholder="Supplier FSSAI Reg #"
                    value={newSup.fssai_reg}
                    onChange={(e) => setNewSup((s) => ({ ...s, fssai_reg: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-semibold cursor-pointer"
                  >
                    Add Supplier
                  </button>
                </form>
              </div>

              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60">
                      <th className="py-3 px-4 font-semibold">Ingredient</th>
                      <th className="py-3 px-4 font-semibold">Batch Photo</th>
                      <th className="py-3 px-4 font-semibold">Stock</th>
                      <th className="py-3 px-4 font-semibold">Expiry</th>
                      <th className="py-3 px-4 font-semibold">Freshness</th>
                      <th className="py-3 px-4 font-semibold">Supervisor Check</th>
                      <th className="py-3 px-4 font-semibold">Quick Restock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                    {transparency?.ingredients.map((ing) => (
                      <tr key={ing.id}>
                        <td className="py-3 px-4 font-medium">{ing.name_en}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            {ing.photo_url && (
                              <img
                                src={ing.photo_url}
                                alt={ing.name_en}
                                className="w-8 h-8 rounded object-cover border border-stone-200 dark:border-stone-700"
                              />
                            )}
                            <ImageUploadField
                              compact
                              label="Photo"
                              value={ing.photo_url || ''}
                              onChange={(url) => void uploadIngredientPhoto(ing.id, url)}
                            />
                            {ing.photo_url && isSupervisor && (
                              <button
                                type="button"
                                onClick={() => void removeRecordPhoto('ingredient', ing.id)}
                                className="text-[11px] font-semibold text-red-600 dark:text-red-400 underline cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">
                          {ing.stock_qty} {ing.unit}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">{ing.expiry_date}</td>
                        <td className="py-3 px-4">
                          <FreshnessIndicator
                            status={ing.freshness_status}
                            daysRemaining={ing.days_remaining}
                          />
                        </td>
                        <td className="py-3 px-4">
                          <VerificationStatusIndicator status={ing.verification_status || 'VERIFIED'} />
                          {ing.verified_by && (
                            <div className="text-[10px] text-stone-500 mt-0.5">{ing.verified_by}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`Manual quantity for ${ing.name_en}`}
                              value={ingEditDraft[ing.id]?.qty ?? String(ing.stock_qty)}
                              onChange={(e) =>
                                setIngEditDraft((d) => ({
                                  ...d,
                                  [ing.id]: {
                                    qty: sanitizeDecimalDraft(e.target.value),
                                    unit: d[ing.id]?.unit ?? ing.unit,
                                  },
                                }))
                              }
                              className="w-16 px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 font-mono text-xs"
                            />
                            <select
                              aria-label={`Unit for ${ing.name_en}`}
                              value={ingEditDraft[ing.id]?.unit ?? ing.unit}
                              onChange={(e) =>
                                setIngEditDraft((d) => ({
                                  ...d,
                                  [ing.id]: {
                                    qty: d[ing.id]?.qty ?? String(ing.stock_qty),
                                    unit: e.target.value,
                                  },
                                }))
                              }
                              className="px-1.5 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs"
                            >
                              {!QUANTITY_UNITS.includes(
                                (ingEditDraft[ing.id]?.unit ?? ing.unit) as (typeof QUANTITY_UNITS)[number]
                              ) && (
                                <option value={ingEditDraft[ing.id]?.unit ?? ing.unit}>
                                  {ingEditDraft[ing.id]?.unit ?? ing.unit}
                                </option>
                              )}
                              {QUANTITY_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                const draft = ingEditDraft[ing.id];
                                const val = Number(draft?.qty ?? ing.stock_qty);
                                if (Number.isFinite(val) && val >= 0) {
                                  void adjustIngredientStock(
                                    ing.id,
                                    val,
                                    draft?.unit ?? ing.unit
                                  );
                                }
                              }}
                              className="px-2 py-1 rounded bg-orange-700 hover:bg-orange-800 text-white font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => void adjustIngredientStock(ing.id, ing.stock_qty + 5)}
                              className="px-2 py-1 rounded border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
                            >
                              +5
                            </button>
                            <button
                              type="button"
                              onClick={() => void adjustIngredientStock(ing.id, ing.stock_qty - 2)}
                              className="px-2 py-1 rounded border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
                            >
                              -2
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* MODULE D: HYGIENE MANAGEMENT */}
          {resolvedActiveMod === 'hygiene' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <form
                  onSubmit={handleAddHygiene}
                  className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3 text-xs"
                >
                  <h3 className="font-display text-sm font-bold">
                    Log Area Inspection & Photo (Timestamp + GPS)
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    <select
                      value={newHyg.area_key}
                      onChange={(e) => {
                        const map: Record<string, string> = {
                          cooking: 'Cooking Area',
                          refrigerators: 'Refrigerators & Freezers',
                          milk_ice_veg_storage: 'Milk, Ice & Vegetables Storage',
                          raw_storage: 'Raw-Material Storage',
                          dishwashing: 'Dishwashing Area',
                          kitchen_linen: 'Kitchen Linen & Towels',
                          water_storage: 'Water Storage',
                          waste_disposal: 'Waste-Disposal Area',
                          dining: 'Dining Area',
                        };
                        setNewHyg((h) => ({
                          ...h,
                          area_key: e.target.value,
                          area_name_en: map[e.target.value] || 'Kitchen Area',
                        }));
                      }}
                      className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    >
                      <option value="cooking">Cooking Area</option>
                      <option value="refrigerators">Refrigerators & Freezers</option>
                      <option value="milk_ice_veg_storage">Milk, Ice & Vegetables Storage</option>
                      <option value="raw_storage">Raw-Material Storage</option>
                      <option value="dishwashing">Dishwashing Area</option>
                      <option value="kitchen_linen">Kitchen Linen & Towels</option>
                      <option value="water_storage">Water Storage</option>
                      <option value="waste_disposal">Waste-Disposal Area</option>
                      <option value="dining">Dining Area</option>
                    </select>
                    <input
                      required
                      placeholder="Cleaning Status"
                      value={newHyg.cleaning_status}
                      onChange={(e) => setNewHyg((h) => ({ ...h, cleaning_status: e.target.value }))}
                      className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        <div className="flex-1 flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/70 text-stone-700 dark:text-stone-300 font-mono select-none">
                          <MapPin className="w-3.5 h-3.5 text-orange-700 dark:text-orange-400 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {newHyg.gps_coords || (gpsStatus === 'detecting' ? 'Detecting GPS...' : 'Auto-GPS pending')}
                          </span>
                          <Lock className="w-3 h-3 text-stone-400 ml-auto shrink-0" aria-hidden="true" />
                        </div>
                        <button
                          type="button"
                          onClick={() => void detectBrowserGps()}
                          disabled={gpsStatus === 'detecting'}
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-60"
                          title="Auto-detect GPS location"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${gpsStatus === 'detecting' ? 'animate-spin' : ''}`} aria-hidden="true" />
                          <span>GPS</span>
                        </button>
                      </div>
                      <p className="text-[10px] text-stone-500 dark:text-stone-400">
                        {gpsMessage || 'Auto-detected GPS only (manual editing disabled)'}
                      </p>
                    </div>
                    <input
                      type="number"
                      step="0.1"
                      placeholder="Temp °C (optional)"
                      value={newHyg.temp_celsius}
                      onChange={(e) => setNewHyg((h) => ({ ...h, temp_celsius: e.target.value }))}
                      className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 self-start"
                    />
                  </div>
                  <ImageUploadField
                    label="Capture Inspection Photo (Live camera only)"
                    value={newHyg.photo_url}
                    onChange={(url) => {
                      setNewHyg((h) => ({ ...h, photo_url: url }));
                      if (url) void detectBrowserGps();
                    }}
                  />
                  <input
                    placeholder="Inspection notes..."
                    value={newHyg.inspector_notes_en}
                    onChange={(e) =>
                      setNewHyg((h) => ({ ...h, inspector_notes_en: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-orange-700 text-white font-semibold cursor-pointer"
                  >
                    Submit Hygiene Record
                  </button>
                </form>

                <form
                  onSubmit={handleAddTemp}
                  className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3 text-xs"
                >
                  <h3 className="font-display text-sm font-bold">
                    Log Chiller / Freezer Temperature
                  </h3>
                  <input
                    required
                    placeholder="Unit Name"
                    value={newTemp.unit_name_en}
                    onChange={(e) => setNewTemp((p) => ({ ...p, unit_name_en: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      required
                      type="number"
                      step="0.1"
                      placeholder="Temp (°C)"
                      value={newTemp.recorded_temp_c}
                      onChange={(e) =>
                        setNewTemp((p) => ({ ...p, recorded_temp_c: Number(e.target.value) }))
                      }
                      className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    />
                    <input
                      placeholder="Target Range"
                      value={newTemp.target_range}
                      onChange={(e) => setNewTemp((p) => ({ ...p, target_range: e.target.value }))}
                      className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-sky-700 text-white font-semibold cursor-pointer"
                  >
                    Save Temperature Reading
                  </button>

                  <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-2">
                    <div className="font-semibold">Quick Cleaning Checklist Sign-Off</div>
                    {transparency?.cleaningChecklists.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{c.task_en}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await verifyCleaning(c.id, 'VERIFIED');
                          }}
                          className={`px-2 py-1 rounded font-semibold shrink-0 cursor-pointer ${
                            c.status === 'VERIFIED'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                              : c.status === 'PENDING'
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400'
                              : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                          }`}
                        >
                          {c.status === 'VERIFIED'
                            ? 'Verified'
                            : c.status === 'PENDING'
                            ? isSupervisor
                              ? 'Verify Done'
                              : 'Pending Supervisor'
                            : isSupervisor
                            ? 'Verify Done'
                            : 'Mark Done'}
                        </button>
                      </div>
                    ))}
                  </div>
                </form>
              </div>

              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60">
                      <th className="py-3 px-4 font-semibold">Zone</th>
                      <th className="py-3 px-4 font-semibold">Timestamp & GPS</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold">Supervisor Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                    {transparency?.hygieneRecords.map((h) => (
                      <tr key={h.id}>
                        <td className="py-3 px-4 font-medium">
                          <div className="flex items-center gap-2.5">
                            {h.photo_url ? (
                              <img
                                src={h.photo_url}
                                alt={h.area_name_en}
                                className="w-9 h-9 rounded object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                              />
                            ) : (
                              <span className="text-[10px] text-stone-400 italic">
                                yet to be upload today&apos;s image
                              </span>
                            )}
                            <div>
                              <div>{h.area_name_en}</div>
                              {h.photo_url && h.image_expired && (
                                <div className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                                  Expired (&gt; 1 day) — hidden publicly
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-stone-500">
                          {h.captured_at} · {h.gps_coords}
                        </td>
                        <td className="py-3 px-4">
                          <VerificationStatusIndicator status={h.verification_status} />
                          {h.verified_by && (
                            <div className="text-[10px] text-stone-500 mt-0.5">{h.verified_by}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 space-x-1.5 whitespace-nowrap">
                          {isSupervisor ? (
                            <>
                              {(['VERIFIED', 'PENDING', 'REJECTED', 'OVERDUE'] as const).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => void verifyHygiene(h.id, st)}
                                  className="px-2 py-1 rounded border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
                                >
                                  {st}
                                </button>
                              ))}
                              {h.photo_url && (
                                <button
                                  type="button"
                                  onClick={() => void removeRecordPhoto('hygiene', h.id)}
                                  className="px-2 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold cursor-pointer"
                                >
                                  Remove Image
                                </button>
                              )}
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                              <Lock className="w-3 h-3" aria-hidden="true" />
                              Supervisor ID &amp; Password Required
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* MODULE E: FOOD SAFETY */}
          {resolvedActiveMod === 'safety' && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddCert}
                className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3 text-xs"
              >
                <h3 className="font-display text-base font-bold">
                  Upload FSSAI / Lab Report / Training Certificate
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    required
                    placeholder="Document Title"
                    value={newCert.title_en}
                    onChange={(e) => setNewCert((c) => ({ ...c, title_en: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <select
                    value={newCert.doc_type}
                    onChange={(e) => setNewCert((c) => ({ ...c, doc_type: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  >
                    <option value="FSSAI License">FSSAI License</option>
                    <option value="Water Quality Report">Water Quality Report</option>
                    <option value="Pest Control">Pest Control</option>
                    <option value="Training Record">Training Record</option>
                  </select>
                  <input
                    required
                    placeholder="Registration / Certificate #"
                    value={newCert.registration_number}
                    onChange={(e) =>
                      setNewCert((c) => ({ ...c, registration_number: e.target.value }))
                    }
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <input
                    required
                    placeholder="Issued By"
                    value={newCert.issued_by}
                    onChange={(e) => setNewCert((c) => ({ ...c, issued_by: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <input
                    type="date"
                    value={newCert.valid_until}
                    onChange={(e) => setNewCert((c) => ({ ...c, valid_until: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <select
                    value={newCert.verification_source}
                    onChange={(e) =>
                      setNewCert((c) => ({ ...c, verification_source: e.target.value }))
                    }
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  >
                    <option value="RESTAURANT_UPLOADED">Restaurant Uploaded</option>
                    <option value="INDEPENDENTLY_VERIFIED">Independently Verified</option>
                  </select>
                </div>
                <input
                  placeholder="Summary notes..."
                  value={newCert.summary_en}
                  onChange={(e) => setNewCert((c) => ({ ...c, summary_en: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
                <ImageUploadField
                  label="Capture Certificate / Report Live Photo (optional)"
                  value={newCert.photo_url}
                  onChange={(url) => setNewCert((c) => ({ ...c, photo_url: url }))}
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-orange-700 text-white font-semibold cursor-pointer"
                >
                  Save Certificate Record
                </button>
              </form>

              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] divide-y divide-stone-200 dark:divide-stone-800 text-xs">
                {transparency?.certifications.map((cert) => (
                  <div key={cert.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {cert.photo_url && (
                        <img
                          src={cert.photo_url}
                          alt={cert.title_en}
                          className="w-11 h-11 rounded object-cover border border-stone-200 dark:border-stone-700"
                        />
                      )}
                      <div>
                        <div className="font-semibold text-stone-900 dark:text-stone-100">
                          {cert.title_en}
                        </div>
                        <div className="text-stone-500">
                          {cert.doc_type} · #{cert.registration_number} · Valid until {cert.valid_until}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <VerificationStatusIndicator status={cert.verification_status} />
                      {cert.photo_url && isSupervisor && (
                        <button
                          type="button"
                          onClick={() => void removeRecordPhoto('certification', cert.id)}
                          className="text-[11px] font-semibold text-red-600 dark:text-red-400 underline cursor-pointer"
                        >
                          Remove Image
                        </button>
                      )}
                      {cert.verified_by && (
                        <div className="text-[10px] text-stone-500">{cert.verified_by}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MODULE F: WASTE LOG */}
          {resolvedActiveMod === 'waste' && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddWaste}
                className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3 text-xs"
              >
                <h3 className="font-display text-base font-bold">Record Daily Food Wastage</h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-[10px] text-stone-500 mb-1">Item Discarded</label>
                    <input
                      required
                      placeholder="Item Discarded"
                      value={newWaste.item_name_en}
                      onChange={(e) => setNewWaste((w) => ({ ...w, item_name_en: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-stone-500 mb-1">Category</label>
                    <select
                      value={newWaste.category}
                      onChange={(e) => setNewWaste((w) => ({ ...w, category: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    >
                      <option value="PREPARED_LEFTOVER">Prepared Leftover</option>
                      <option value="INGREDIENT_EXPIRED">Expired Ingredient</option>
                      <option value="PREP_TRIM">Prep Trimmings</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-stone-500 mb-1">Quantity (manual)</label>
                    <input
                      required
                      type="text"
                      inputMode="decimal"
                      placeholder="Enter quantity (e.g. 1.5)"
                      value={newWaste.quantity}
                      onChange={(e) =>
                        setNewWaste((w) => ({
                          ...w,
                          quantity: sanitizeDecimalDraft(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-stone-500 mb-1">Unit</label>
                    <select
                      aria-label="Wastage unit"
                      value={newWaste.unit}
                      onChange={(e) => setNewWaste((w) => ({ ...w, unit: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    >
                      {QUANTITY_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                      <option value="CUSTOM">Custom unit...</option>
                    </select>
                  </div>
                </div>
                {newWaste.unit === 'CUSTOM' && (
                  <input
                    required
                    placeholder="Enter custom unit (e.g. trays, boxes)"
                    value={newWaste.custom_unit}
                    onChange={(e) =>
                      setNewWaste((w) => ({ ...w, custom_unit: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    placeholder="Reason for disposal"
                    value={newWaste.reason_en}
                    onChange={(e) => setNewWaste((w) => ({ ...w, reason_en: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <input
                    placeholder="Disposal method"
                    value={newWaste.disposal_method_en}
                    onChange={(e) =>
                      setNewWaste((w) => ({ ...w, disposal_method_en: e.target.value }))
                    }
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>
                <ImageUploadField
                  label="Capture Disposal / Wastage Live Photo (optional)"
                  value={newWaste.photo_url}
                  onChange={(url) => setNewWaste((w) => ({ ...w, photo_url: url }))}
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-orange-700 text-white font-semibold cursor-pointer"
                >
                  Log Food Waste
                </button>
              </form>

              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] divide-y divide-stone-200 dark:divide-stone-800 text-xs">
                {transparency?.foodWastage.map((w) => {
                  const displayQty = w.quantity && w.quantity > 0 ? w.quantity : w.quantity_kg;
                  const displayUnit = w.unit || 'kg';
                  const draft = wasteEditDraft[w.id];
                  return (
                    <div key={w.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {w.photo_url && (
                          <img
                            src={w.photo_url}
                            alt={w.item_name_en}
                            className="w-10 h-10 rounded object-cover border border-stone-200 dark:border-stone-700"
                          />
                        )}
                        <div>
                          <div className="font-semibold text-stone-900 dark:text-stone-100">
                            {w.item_name_en} ({displayQty} {displayUnit})
                          </div>
                          <div className="text-stone-500">
                            {w.date} · {w.disposal_method_en} · Logged by {w.recorded_by}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Edit quantity for ${w.item_name_en}`}
                            value={draft?.qty ?? String(displayQty)}
                            onChange={(e) =>
                              setWasteEditDraft((d) => ({
                                ...d,
                                [w.id]: {
                                  qty: sanitizeDecimalDraft(e.target.value),
                                  unit: d[w.id]?.unit ?? displayUnit,
                                },
                              }))
                            }
                            className="w-16 px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 font-mono text-xs"
                          />
                          <select
                            aria-label={`Edit unit for ${w.item_name_en}`}
                            value={draft?.unit ?? displayUnit}
                            onChange={(e) =>
                              setWasteEditDraft((d) => ({
                                ...d,
                                [w.id]: {
                                  qty: d[w.id]?.qty ?? String(displayQty),
                                  unit: e.target.value,
                                },
                              }))
                            }
                            className="px-1.5 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs"
                          >
                            {!QUANTITY_UNITS.includes(
                              (draft?.unit ?? displayUnit) as (typeof QUANTITY_UNITS)[number]
                            ) && (
                              <option value={draft?.unit ?? displayUnit}>
                                {draft?.unit ?? displayUnit}
                              </option>
                            )}
                            {QUANTITY_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              void saveWasteQuantityEdit(
                                w.id,
                                draft?.qty ?? String(displayQty),
                                draft?.unit ?? displayUnit
                              )
                            }
                            className="px-2 py-1 rounded border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 font-semibold cursor-pointer"
                          >
                            Update
                          </button>
                        </div>
                        <VerificationStatusIndicator status={w.verification_status || 'VERIFIED'} />
                        {w.photo_url && isSupervisor && (
                          <button
                            type="button"
                            onClick={() => void removeRecordPhoto('wastage', w.id)}
                            className="text-[11px] font-semibold text-red-600 dark:text-red-400 underline cursor-pointer"
                          >
                            Remove Image
                          </button>
                        )}
                        {w.verified_by && (
                          <div className="text-[10px] text-stone-500">{w.verified_by}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* MODULE G: FEEDBACK & COMPLAINTS */}
          {resolvedActiveMod === 'feedback' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold">Customer Reviews</h3>
                {transparency?.reviews.map((r) => (
                  <div
                    key={r.id}
                    className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-2"
                  >
                    <div className="font-semibold">{r.customer_display_name}</div>
                    <p className="text-stone-600 dark:text-stone-300">{r.comment}</p>
                    {r.staff_reply ? (
                      <div className="p-2 rounded bg-stone-50 dark:bg-stone-900">
                        Replied: {r.staff_reply}
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          placeholder="Write public reply..."
                          value={replyDraft[r.id] || ''}
                          onChange={(e) =>
                            setReplyDraft((d) => ({ ...d, [r.id]: e.target.value }))
                          }
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/staff/reviews/${r.id}/reply`, {
                              method: 'POST',
                              body: JSON.stringify({ reply: replyDraft[r.id] || '' }),
                            });
                            await refreshTransparency();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-orange-700 text-white font-semibold cursor-pointer"
                        >
                          Reply
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-base font-bold">Complaints Resolution</h3>
                {transparency?.complaints.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-2"
                  >
                    <div className="flex justify-between font-semibold">
                      <span>{c.subject}</span>
                      <span>{c.status}</span>
                    </div>
                    <p className="text-stone-600 dark:text-stone-300">{c.description}</p>
                    <input
                      placeholder="Resolution notes..."
                      value={compNoteDraft[c.id] ?? c.resolution_notes}
                      onChange={(e) =>
                        setCompNoteDraft((d) => ({ ...d, [c.id]: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    />
                    <div className="flex gap-2">
                      {(['INVESTIGATING', 'RESOLVED'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/staff/complaints/${c.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                status: st,
                                resolution_notes: compNoteDraft[c.id] ?? c.resolution_notes,
                              }),
                            });
                            await refreshTransparency();
                          }}
                          className="px-3 py-1 rounded border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 font-semibold cursor-pointer"
                        >
                          Mark {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MODULE H: REPORTS & ANALYTICS (Chart.js) */}
          {resolvedActiveMod === 'reports' && reports && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800">
                  <div className="text-xs text-stone-500">Total Sales Revenue</div>
                  <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
                    ₹{reports.total_revenue.toFixed(2)}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800">
                  <div className="text-xs text-stone-500">Today&apos;s Revenue</div>
                  <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
                    ₹{reports.today_revenue.toFixed(2)}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800">
                  <div className="text-xs text-stone-500">Total Orders Processed</div>
                  <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
                    {reports.total_orders}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3">
                  <h3 className="font-display text-sm font-bold">Daily Revenue (₹)</h3>
                  <div className="h-64">
                    <Bar
                      data={dailySalesChart}
                      options={{
                        maintainAspectRatio: false,
                        plugins: { legend: { display: false } },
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

                <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3">
                  <h3 className="font-display text-sm font-bold">Order Status Breakdown</h3>
                  <div className="h-64">
                    <Doughnut
                      data={orderStatusChart}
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
              </div>

              <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3">
                <h3 className="font-display text-sm font-bold">Top Ordered Dishes</h3>
                <div className="divide-y divide-stone-200 dark:divide-stone-800 text-xs">
                  {reports.top_dishes.map((td) => (
                    <div key={td.dish_name_en} className="py-2.5 flex justify-between">
                      <span className="font-medium">
                        {lang === 'hi' ? td.dish_name_hi : td.dish_name_en}
                      </span>
                      <span className="font-mono tabular-nums">
                        {td.total_qty} sold · ₹{td.total_sales.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* MODULE J: SUPERVISOR PORTAL (LOCKED FOR REGULAR STAFF — REQUIRES SUPERVISOR ID & PASSWORD) */}
          {resolvedActiveMod === 'verify' && !isSupervisor && (
            <div className="max-w-md mx-auto p-6 rounded-2xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-400">
                  <Lock className="w-4 h-4" />
                  <span>Supervisor Portal Restricted</span>
                </div>
                <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
                  Supervisor ID &amp; Password Required
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  You are currently signed in as regular staff ({user.email}). Other staff cannot access the Supervisor Portal. Enter a valid Supervisor ID (e.g. SUP-101) and password to approve or remove images and verify records.
                </p>
              </div>
              <form onSubmit={handleSupervisorLogin} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Supervisor ID
                  </label>
                  <input
                    required
                    type="text"
                    value={supIdInput}
                    onChange={(e) => setSupIdInput(e.target.value)}
                    placeholder="SUP-101"
                    className="w-full px-3 py-2 font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Supervisor Password
                  </label>
                  <input
                    required
                    type="password"
                    value={supPassInput}
                    onChange={(e) => setSupPassInput(e.target.value)}
                    placeholder="Enter Supervisor password"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>
                {supAuthErr && <p className="font-medium text-red-600">{supAuthErr}</p>}
                <button
                  type="submit"
                  disabled={supAuthLoading}
                  className="w-full py-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-orange-600 text-white font-semibold cursor-pointer"
                >
                  {supAuthLoading ? 'Verifying...' : 'Unlock Supervisor Portal'}
                </button>
              </form>
            </div>
          )}

          {resolvedActiveMod === 'verify' && isSupervisor && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100">
                    {t('staffVerify')}
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Supervisor-only approval &amp; image control: photos display publicly only after Supervisor approval and expire automatically after 1 day.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {pendingVerificationCount} pending items
                </span>
              </div>

              {pendingVerificationCount === 0 ? (
                <div className="p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171A21] text-center space-y-2">
                  <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    All non-order records are verified
                  </div>
                  <p className="text-xs text-stone-500">
                    Whenever staff upload images, stock batches, hygiene logs, or disposal records, they appear here for Supervisor sign-off.
                  </p>
                </div>
              ) : (
                <div className="space-y-5 text-xs">
                  {/* 1. Dish Photos */}
                  {pendingDishPhotos.length > 0 && (
                    <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3">
                      <h3 className="font-display text-sm font-bold">
                        Uploaded Dish Images ({pendingDishPhotos.length})
                      </h3>
                      <div className="divide-y divide-stone-200 dark:divide-stone-800">
                        {pendingDishPhotos.map((d) => (
                          <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              {d.image_url && (
                                <img
                                  src={d.image_url}
                                  alt={d.name_en}
                                  className="w-14 h-14 rounded-lg object-cover border border-stone-200 dark:border-stone-700"
                                />
                              )}
                              <div>
                                <div className="font-semibold text-stone-900 dark:text-stone-100">
                                  {d.name_en}
                                </div>
                                <div className="text-stone-500">Hidden publicly until Supervisor approves</div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void verifyDishImage(d.id, true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Approve Image
                              </button>
                              {d.image_url && (
                                <button
                                  type="button"
                                  onClick={() => void removeRecordPhoto('dish', d.id)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Remove Image
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 2. Stock & Ingredient Batches */}
                  {pendingIngredients.length > 0 && (
                    <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3">
                      <h3 className="font-display text-sm font-bold">
                        Ingredient & Stock Batches ({pendingIngredients.length})
                      </h3>
                      <div className="divide-y divide-stone-200 dark:divide-stone-800">
                        {pendingIngredients.map((ing) => (
                          <div key={ing.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              {ing.photo_url && (
                                <img
                                  src={ing.photo_url}
                                  alt={ing.name_en}
                                  className="w-12 h-12 rounded-lg object-cover border border-stone-200 dark:border-stone-700"
                                />
                              )}
                              <div>
                                <div className="font-semibold text-stone-900 dark:text-stone-100">
                                  {ing.name_en} · {ing.stock_qty} {ing.unit}
                                </div>
                                <div className="text-stone-500">
                                  Purchased {ing.purchase_date} · Expires {ing.expiry_date} · Submitted by{' '}
                                  {ing.submitted_by || 'Staff'}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void verifyIngredient(ing.id, 'VERIFIED')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void verifyIngredient(ing.id, 'REJECTED')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                              {ing.photo_url && (
                                <button
                                  type="button"
                                  onClick={() => void removeRecordPhoto('ingredient', ing.id)}
                                  className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-red-600 font-semibold cursor-pointer"
                                >
                                  Remove Image
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 3. Food Waste & Disposal */}
                  {pendingWaste.length > 0 && (
                    <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3">
                      <h3 className="font-display text-sm font-bold">
                        Food Waste & Disposal Logs ({pendingWaste.length})
                      </h3>
                      <div className="divide-y divide-stone-200 dark:divide-stone-800">
                        {pendingWaste.map((w) => (
                          <div key={w.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              {w.photo_url && (
                                <img
                                  src={w.photo_url}
                                  alt={w.item_name_en}
                                  className="w-12 h-12 rounded-lg object-cover border border-stone-200 dark:border-stone-700"
                                />
                              )}
                              <div>
                                <div className="font-semibold text-stone-900 dark:text-stone-100">
                                  {w.item_name_en} · {w.quantity && w.quantity > 0 ? w.quantity : w.quantity_kg} {w.unit || 'kg'}
                                </div>
                                <div className="text-stone-500">
                                  {w.reason_en} · {w.disposal_method_en} · Logged by {w.recorded_by}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void verifyWastage(w.id, 'VERIFIED')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void verifyWastage(w.id, 'REJECTED')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                              {w.photo_url && (
                                <button
                                  type="button"
                                  onClick={() => void removeRecordPhoto('wastage', w.id)}
                                  className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-red-600 font-semibold cursor-pointer"
                                >
                                  Remove Image
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 4. Hygiene Photos, Cleaning & Temperature */}
                  {(pendingHygiene.length > 0 || pendingCleaning.length > 0 || pendingTemps.length > 0) && (
                    <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3">
                      <h3 className="font-display text-sm font-bold">
                        Hygiene Inspections, Cleaning & Temperature Logs
                      </h3>
                      <div className="divide-y divide-stone-200 dark:divide-stone-800">
                        {pendingHygiene.map((h) => (
                          <div key={`hyg-${h.id}`} className="py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              {h.photo_url && (
                                <img
                                  src={h.photo_url}
                                  alt={h.area_name_en}
                                  className="w-12 h-12 rounded-lg object-cover border border-stone-200 dark:border-stone-700"
                                />
                              )}
                              <div>
                                <div className="font-semibold text-stone-900 dark:text-stone-100">
                                  Hygiene: {h.area_name_en} — {h.cleaning_status}
                                </div>
                                <div className="text-stone-500">
                                  {h.captured_at} · {h.gps_coords} · Submitted by {h.submitted_by || 'Staff'}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void verifyHygiene(h.id, 'VERIFIED')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
                              >
                                Approve Image
                              </button>
                              <button
                                type="button"
                                onClick={() => void verifyHygiene(h.id, 'REJECTED')}
                                className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold cursor-pointer"
                              >
                                Reject
                              </button>
                              {h.photo_url && (
                                <button
                                  type="button"
                                  onClick={() => void removeRecordPhoto('hygiene', h.id)}
                                  className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-red-600 font-semibold cursor-pointer"
                                >
                                  Remove Image
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                        {pendingCleaning.map((c) => (
                          <div key={`cln-${c.id}`} className="py-3 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="font-semibold text-stone-900 dark:text-stone-100">
                                Checklist: {c.task_en} ({c.area_name_en})
                              </div>
                              <div className="text-stone-500">
                                Marked done by {c.completed_by} ({c.last_completed_at})
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void verifyCleaning(c.id, 'VERIFIED')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
                            >
                              Verify Task
                            </button>
                          </div>
                        ))}
                        {pendingTemps.map((tl) => (
                          <div key={`tmp-${tl.id}`} className="py-3 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="font-semibold text-stone-900 dark:text-stone-100">
                                Temp: {tl.unit_name_en} ({tl.recorded_temp_c}°C)
                              </div>
                              <div className="text-stone-500">
                                Target {tl.target_range} · Logged by {tl.recorded_by} ({tl.recorded_at})
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void verifyTemperature(tl.id, 'VERIFIED')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
                              >
                                Verify Reading
                              </button>
                              <button
                                type="button"
                                onClick={() => void verifyTemperature(tl.id, 'OVERDUE')}
                                className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400 font-semibold cursor-pointer"
                              >
                                Flag Overdue
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 5. Safety Certificates */}
                  {pendingCerts.length > 0 && (
                    <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3">
                      <h3 className="font-display text-sm font-bold">
                        Food Safety & Lab Certificates ({pendingCerts.length})
                      </h3>
                      <div className="divide-y divide-stone-200 dark:divide-stone-800">
                        {pendingCerts.map((cert) => (
                          <div key={cert.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              {cert.photo_url && (
                                <img
                                  src={cert.photo_url}
                                  alt={cert.title_en}
                                  className="w-12 h-12 rounded-lg object-cover border border-stone-200 dark:border-stone-700"
                                />
                              )}
                              <div>
                                <div className="font-semibold text-stone-900 dark:text-stone-100">
                                  {cert.title_en} (#{cert.registration_number})
                                </div>
                                <div className="text-stone-500">
                                  {cert.doc_type} · Submitted by {cert.submitted_by || 'Staff'}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void verifyCertification(cert.id, 'VERIFIED')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
                              >
                                Approve Document
                              </button>
                              <button
                                type="button"
                                onClick={() => void verifyCertification(cert.id, 'REJECTED')}
                                className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold cursor-pointer"
                              >
                                Reject
                              </button>
                              {cert.photo_url && (
                                <button
                                  type="button"
                                  onClick={() => void removeRecordPhoto('certification', cert.id)}
                                  className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-red-600 font-semibold cursor-pointer"
                                >
                                  Remove Image
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Supervisor Image Control: Inspect, Approve, or Remove Hygiene Images (with 1-day expiry check) */}
              <div className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100">
                    Kitchen Hygiene Photos (1-Day Expiry &amp; Supervisor Image Removal)
                  </h3>
                  <span className="text-[11px] text-stone-500">
                    Expired or removed photos show &ldquo;yet to be upload today&apos;s image&rdquo; publicly
                  </span>
                </div>
                <div className="divide-y divide-stone-200 dark:divide-stone-800">
                  {transparency?.hygieneRecords.map((h) => (
                    <div key={`sup-img-${h.id}`} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {h.photo_url ? (
                          <img
                            src={h.photo_url}
                            alt={h.area_name_en}
                            className="w-14 h-10 rounded-lg object-cover border border-stone-200 dark:border-stone-700"
                          />
                        ) : (
                          <div className="w-24 h-10 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 flex items-center justify-center text-[10px] text-stone-400 text-center px-1">
                            Blank
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-stone-900 dark:text-stone-100">
                            {h.area_name_en}
                          </div>
                          <div className="text-stone-500">
                            {h.photo_url
                              ? h.image_expired
                                ? 'Expired (> 1 day) — hidden from customers'
                                : h.verification_status === 'VERIFIED'
                                ? `Approved & Live Today (${h.photo_uploaded_at || h.captured_at})`
                                : 'Awaiting Supervisor approval'
                              : 'yet to be upload today\'s image'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {h.photo_url && h.verification_status !== 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={() => void verifyHygiene(h.id, 'VERIFIED')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {h.photo_url && (
                          <button
                            type="button"
                            onClick={() => void removeRecordPhoto('hygiene', h.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove Image
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* MODULE I: OWNER STAFF & PERMISSIONS */}
          {resolvedActiveMod === 'accounts' && user.role === 'OWNER' && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateStaff}
                className="p-5 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-4 text-xs"
              >
                <h3 className="font-display text-base font-bold">
                  Create Staff / Supervisor Account & Assign Permissions
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    placeholder="Full Name"
                    value={newStaff.name}
                    onChange={(e) => setNewStaff((s) => ({ ...s, name: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <input
                    required
                    type="email"
                    placeholder="Email Address"
                    value={newStaff.email}
                    onChange={(e) => setNewStaff((s) => ({ ...s, email: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <input
                    placeholder="Phone"
                    value={newStaff.phone}
                    onChange={(e) => setNewStaff((s) => ({ ...s, phone: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                  <input
                    required
                    minLength={6}
                    type="password"
                    placeholder="Password (min 6 chars)"
                    value={newStaff.password}
                    onChange={(e) => setNewStaff((s) => ({ ...s, password: e.target.value }))}
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-300 mb-1">
                      Account Role
                    </label>
                    <select
                      value={newStaff.role}
                      onChange={(e) => {
                        const nextRole = e.target.value === 'SUPERVISOR' ? 'SUPERVISOR' : 'STAFF';
                        setNewStaff((s) => ({
                          ...s,
                          role: nextRole,
                          permissions: s.permissions.filter((p) => p !== 'verify_records'),
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                    >
                      <option value="STAFF">Standard Staff (Orders &amp; Data Entry — No Supervisor Access)</option>
                      <option value="SUPERVISOR">Supervisor (Requires Supervisor ID &amp; Password)</option>
                    </select>
                  </div>
                  {newStaff.role === 'SUPERVISOR' && (
                    <div>
                      <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-300 mb-1">
                        Supervisor ID (optional, auto-assigned e.g. SUP-101)
                      </label>
                      <input
                        placeholder="e.g. SUP-101"
                        value={newStaff.staff_code}
                        onChange={(e) => setNewStaff((s) => ({ ...s, staff_code: e.target.value }))}
                        className="w-full px-3 py-2 font-mono rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                      />
                    </div>
                  )}
                </div>
                {staffCreateErr && <p className="text-xs font-medium text-red-600">{staffCreateErr}</p>}
                <div className="flex flex-wrap gap-3">
                  {ALL_PERMS.map((p) => (
                    <label key={p.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newStaff.permissions.includes(p.id)}
                        onChange={(e) => {
                          setNewStaff((s) => ({
                            ...s,
                            permissions: e.target.checked
                              ? [...s.permissions, p.id]
                              : s.permissions.filter((x) => x !== p.id),
                          }));
                        }}
                      />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-orange-700 text-white font-semibold cursor-pointer"
                >
                  Create Account
                </button>
              </form>

              <div className="space-y-3">
                {staffAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="p-4 rounded-xl bg-white dark:bg-[#171A21] border border-stone-200 dark:border-stone-800 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-sm">{acc.name}</span> ·{' '}
                        <span className="text-stone-500">{acc.email}</span> ·{' '}
                        <span className="font-semibold text-orange-700 dark:text-orange-400">
                          {acc.role}
                        </span>
                        {acc.staff_code && (
                          <span className="ml-2 font-mono font-semibold px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200">
                            ID: {acc.staff_code}
                          </span>
                        )}
                      </div>
                      {(acc.role === 'STAFF' || acc.role === 'SUPERVISOR') && (
                        <div className="flex items-center gap-2">
                          <select
                            value={acc.role}
                            onChange={(e) =>
                              void changeStaffRole(
                                acc,
                                e.target.value === 'SUPERVISOR' ? 'SUPERVISOR' : 'STAFF'
                              )
                            }
                            className="px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                          >
                            <option value="STAFF">STAFF</option>
                            <option value="SUPERVISOR">SUPERVISOR</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => toggleStaffActive(acc)}
                            className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                              acc.active
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                                : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400'
                            }`}
                          >
                            {acc.active ? 'Active' : 'Deactivated'}
                          </button>
                        </div>
                      )}
                    </div>

                    {(acc.role === 'STAFF' || acc.role === 'SUPERVISOR') && (
                      <div className="flex flex-wrap gap-3 pt-2 border-t border-stone-100 dark:border-stone-800">
                        {ALL_PERMS.map((p) => (
                          <label key={p.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={acc.permissions.includes(p.id)}
                              onChange={() => toggleStaffPerm(acc, p.id)}
                            />
                            <span>{p.label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {acc.role === 'OWNER' && (
                      <div className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Full administrative & supervisor permissions
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
