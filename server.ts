import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { db, initDatabase, computeFreshness, isImageExpiredOneDay } from './server/db.ts';
import {
  ALL_STAFF_PERMISSIONS,
  STANDARD_STAFF_PERMISSIONS,
  hashPassword,
  isSupervisorOrOwner,
  optionalAuth,
  requireAuth,
  requirePermission,
  requireRole,
  requireSupervisor,
  signToken,
  verifyPassword,
  type AuthenticatedRequest,
  type StaffPermission,
  type UserRole,
} from './server/auth.ts';
import { broadcastEvent, getActiveWsCount, initWebSocketServer } from './server/ws.ts';

dotenv.config();
initDatabase();

// Store uploaded photos on the persistent volume in production.
const dataDir = path.resolve(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || process.cwd());
fs.mkdirSync(dataDir, { recursive: true });
const uploadsDir = path.join(dataDir, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(uploadsDir));

function maskName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'Guest';
  const first = parts[0];
  const maskedFirst = first.length > 1 ? `${first[0]}***` : first;
  if (parts.length === 1) return maskedFirst;
  return `${maskedFirst} ${parts.slice(1).join(' ')}`;
}

function maskPhone(phone: string): string {
  const clean = phone.trim();
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

function buildMenuPayload(callerIsSupervisor = false) {
  const categories = db
    .prepare('SELECT * FROM menu_categories ORDER BY sort_order ASC, id ASC')
    .all() as Array<Record<string, unknown>>;

  const dishes = db
    .prepare(
      `SELECT d.*, n.calories, n.protein_g, n.carbs_g, n.total_fat_g, n.saturated_fat_g,
              n.sugar_g, n.sodium_mg, n.fiber_g, n.allergens_json
       FROM dishes d
       LEFT JOIN dish_nutrition n ON n.dish_id = d.id
       ORDER BY d.category_id ASC, d.id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const links = db
    .prepare(
      `SELECT di.dish_id, di.quantity_label_en, di.quantity_label_hi,
              i.id as ingredient_id, i.name_en, i.name_hi, i.unit, i.stock_qty,
              i.purchase_date, i.expiry_date, i.storage_condition_en, i.storage_condition_hi,
              i.is_frozen, s.name as supplier_name, s.location as supplier_location, s.fssai_reg as supplier_fssai
       FROM dish_ingredients di
       JOIN ingredients i ON i.id = di.ingredient_id
       LEFT JOIN suppliers s ON s.id = i.supplier_id
       ORDER BY di.id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const linksByDish = new Map<number, Array<Record<string, unknown>>>();
  for (const row of links) {
    const dishId = Number(row.dish_id);
    const freshness = computeFreshness(String(row.expiry_date));
    const enriched = {
      ...row,
      freshness_status: freshness.status,
      days_remaining: freshness.daysRemaining,
    };
    const arr = linksByDish.get(dishId) ?? [];
    arr.push(enriched);
    linksByDish.set(dishId, arr);
  }

  const enrichedDishes = dishes.map((d) => {
    const dishId = Number(d.id);
    let dietTags: string[] = [];
    let allergens: string[] = [];
    try {
      dietTags = JSON.parse(String(d.diet_tags_json || '[]'));
    } catch {
      dietTags = [];
    }
    try {
      allergens = JSON.parse(String(d.allergens_json || '[]'));
    } catch {
      allergens = [];
    }
    const base = Number(d.base_price);
    const gstPct = Number(d.gst_percent);
    const pkg = Number(d.packaging_charge);
    const gstAmount = Math.round(base * (gstPct / 100) * 100) / 100;

    const rawUrl = String(d.image_url || '');
    const uploadedAt = String(d.photo_uploaded_at || '');
    const hasUploadedPhoto = rawUrl.startsWith('/uploads/') || Boolean(uploadedAt);
    const imageApproved = Boolean(d.image_verified ?? 1);
    const imageExpired = rawUrl && hasUploadedPhoto ? isImageExpiredOneDay(uploadedAt) : false;
    const publicVisible = Boolean(rawUrl) && imageApproved && !imageExpired;
    const exposedUrl = callerIsSupervisor ? rawUrl : publicVisible ? rawUrl : '';

    return {
      ...d,
      image_url: exposedUrl,
      available: Boolean(d.available),
      is_veg: Boolean(d.is_veg),
      is_vegan: Boolean(d.is_vegan),
      uses_frozen: Boolean(d.uses_frozen),
      added_sugar: Boolean(d.added_sugar),
      artificial_color: Boolean(d.artificial_color),
      image_verified: imageApproved,
      image_approved: imageApproved,
      image_expired: imageExpired,
      diet_tags: dietTags,
      allergens,
      gst_amount: gstAmount,
      dine_in_total: Math.round((base + gstAmount) * 100) / 100,
      takeaway_total: Math.round((base + gstAmount + pkg) * 100) / 100,
      ingredients: linksByDish.get(dishId) ?? [],
    };
  });

  return { categories, dishes: enrichedDishes };
}

function buildTransparencyPayload(callerIsSupervisor = false) {
  const rawIngredients = db
    .prepare(
      `SELECT i.*, s.name as supplier_name, s.location as supplier_location, s.fssai_reg as supplier_fssai, s.contact_phone as supplier_phone
       FROM ingredients i
       LEFT JOIN suppliers s ON s.id = i.supplier_id
       ORDER BY i.expiry_date ASC, i.id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const dishLinks = db
    .prepare(
      `SELECT di.ingredient_id, d.id as dish_id, d.name_en, d.name_hi
       FROM dish_ingredients di
       JOIN dishes d ON d.id = di.dish_id`
    )
    .all() as Array<Record<string, unknown>>;

  const dishesByIngredient = new Map<number, Array<{ id: number; name_en: string; name_hi: string }>>();
  for (const l of dishLinks) {
    const ingId = Number(l.ingredient_id);
    const list = dishesByIngredient.get(ingId) ?? [];
    list.push({ id: Number(l.dish_id), name_en: String(l.name_en), name_hi: String(l.name_hi) });
    dishesByIngredient.set(ingId, list);
  }

  const ingredients = rawIngredients.map((ing) => {
    const freshness = computeFreshness(String(ing.expiry_date));
    const stock = Number(ing.stock_qty);
    const threshold = Number(ing.min_threshold);
    const rawPhoto = String(ing.photo_url || '');
    const approved = String(ing.verification_status || 'VERIFIED') === 'VERIFIED';
    const expired = rawPhoto
      ? isImageExpiredOneDay(String(ing.photo_uploaded_at || ing.verified_at || ing.updated_at || ''))
      : false;
    const exposedPhoto = callerIsSupervisor ? rawPhoto : approved && !expired ? rawPhoto : '';
    return {
      ...ing,
      photo_url: exposedPhoto,
      image_approved: approved,
      image_expired: expired,
      is_frozen: Boolean(ing.is_frozen),
      freshness_status: freshness.status,
      days_remaining: freshness.daysRemaining,
      low_stock: stock <= threshold,
      linked_dishes: dishesByIngredient.get(Number(ing.id)) ?? [],
    };
  });

  const rawHygieneRecords = db
    .prepare('SELECT * FROM hygiene_records ORDER BY id ASC')
    .all() as Array<Record<string, unknown>>;
  const hygieneRecords: Array<Record<string, unknown>> = rawHygieneRecords.map((h) => {
    const rawPhoto = String(h.photo_url || '');
    const approved = String(h.verification_status || 'PENDING') === 'VERIFIED';
    const expired = rawPhoto
      ? isImageExpiredOneDay(String(h.photo_uploaded_at || h.captured_at || ''))
      : true;
    const exposedPhoto = callerIsSupervisor ? rawPhoto : approved && !expired ? rawPhoto : '';
    return {
      ...h,
      photo_url: exposedPhoto,
      image_approved: approved,
      image_expired: expired,
    };
  });

  const cleaningChecklists = db
    .prepare('SELECT * FROM cleaning_checklists ORDER BY id ASC')
    .all() as Array<Record<string, unknown>>;
  const temperatureLogs = db
    .prepare('SELECT * FROM temperature_logs ORDER BY id DESC')
    .all() as Array<Record<string, unknown>>;
  const rawCertifications = db
    .prepare('SELECT * FROM certifications ORDER BY id ASC')
    .all() as Array<Record<string, unknown>>;
  const certifications: Array<Record<string, unknown>> = rawCertifications.map((c) => {
    const rawPhoto = String(c.photo_url || '');
    const approved = String(c.verification_status || 'PENDING') === 'VERIFIED';
    const expired = rawPhoto
      ? isImageExpiredOneDay(String(c.photo_uploaded_at || c.verified_at || ''))
      : false;
    const exposedPhoto = callerIsSupervisor ? rawPhoto : approved && !expired ? rawPhoto : '';
    return {
      ...c,
      photo_url: exposedPhoto,
      image_approved: approved,
      image_expired: expired,
    };
  });

  const rawFoodWastage = db
    .prepare('SELECT * FROM food_wastage ORDER BY date DESC, id DESC')
    .all() as Array<Record<string, unknown>>;
  const foodWastage: Array<Record<string, unknown>> = rawFoodWastage.map((w) => {
    const rawPhoto = String(w.photo_url || '');
    const approved = String(w.verification_status || 'VERIFIED') === 'VERIFIED';
    const expired = rawPhoto
      ? isImageExpiredOneDay(String(w.photo_uploaded_at || w.verified_at || w.date || ''))
      : false;
    const exposedPhoto = callerIsSupervisor ? rawPhoto : approved && !expired ? rawPhoto : '';
    return {
      ...w,
      photo_url: exposedPhoto,
      image_approved: approved,
      image_expired: expired,
    };
  });

  const suppliers = db
    .prepare('SELECT * FROM suppliers ORDER BY id ASC')
    .all() as Array<Record<string, unknown>>;

  const reviews = db
    .prepare(
      `SELECT r.id, r.order_id, r.customer_display_name, r.dish_id, d.name_en as dish_name_en, d.name_hi as dish_name_hi,
              r.taste_rating, r.quality_rating, r.hygiene_rating, r.service_rating, r.value_rating,
              r.comment, r.verified_order, r.staff_reply, r.replied_at, r.created_at
       FROM reviews r
       LEFT JOIN dishes d ON d.id = r.dish_id
       ORDER BY r.id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const complaints = db
    .prepare(
      `SELECT id, order_id, customer_display_name, category, subject, description, status, resolution_notes, resolved_at, created_at
       FROM complaints
       ORDER BY id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  // Documentation & Transparency Metrics (never arbitrary safety score)
  const totalDishes = (db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number }).c;
  const dishesWithIngredients = (
    db.prepare('SELECT COUNT(DISTINCT dish_id) as c FROM dish_ingredients').get() as { c: number }
  ).c;
  const dishesWithNutrition = (
    db.prepare('SELECT COUNT(DISTINCT dish_id) as c FROM dish_nutrition').get() as { c: number }
  ).c;
  const ingredientsWithExpiry = rawIngredients.filter((i) => Boolean(i.expiry_date)).length;

  const verifiedHygieneCount = hygieneRecords.filter((h) => h.verification_status === 'VERIFIED').length;
  const independentHygieneCount = hygieneRecords.filter(
    (h) => h.verification_source === 'INDEPENDENTLY_VERIFIED'
  ).length;
  const resolvedComplaints = complaints.filter((c) => c.status === 'RESOLVED').length;

  const monthlyWasteMap = new Map<string, number>();
  for (const w of foodWastage) {
    const month = String(w.date).slice(0, 7);
    monthlyWasteMap.set(month, (monthlyWasteMap.get(month) ?? 0) + Number(w.quantity_kg));
  }
  const monthlyWastage = Array.from(monthlyWasteMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, total_kg]) => ({ month, total_kg: Math.round(total_kg * 100) / 100 }));

  const metrics = {
    total_dishes: totalDishes,
    pct_dishes_with_ingredients: totalDishes ? Math.round((dishesWithIngredients / totalDishes) * 100) : 0,
    pct_dishes_with_nutrition: totalDishes ? Math.round((dishesWithNutrition / totalDishes) * 100) : 0,
    total_ingredients: ingredients.length,
    pct_ingredients_with_expiry: ingredients.length
      ? Math.round((ingredientsWithExpiry / ingredients.length) * 100)
      : 0,
    fresh_ingredients_count: ingredients.filter((i) => i.freshness_status === 'Fresh').length,
    nearing_expiry_count: ingredients.filter((i) => i.freshness_status === 'Nearing Expiry').length,
    expired_ingredients_count: ingredients.filter((i) => i.freshness_status === 'Expired').length,
    hygiene_records_total: hygieneRecords.length,
    hygiene_verified_count: verifiedHygieneCount,
    hygiene_independently_verified_count: independentHygieneCount,
    certifications_total: certifications.length,
    certifications_independently_verified: certifications.filter(
      (c) => c.verification_source === 'INDEPENDENTLY_VERIFIED'
    ).length,
    complaints_total: complaints.length,
    complaints_resolved: resolvedComplaints,
    monthly_wastage: monthlyWastage,
  };

  return {
    ingredients,
    suppliers,
    hygieneRecords,
    cleaningChecklists,
    temperatureLogs,
    certifications,
    foodWastage,
    reviews,
    complaints,
    metrics,
  };
}

function hydrateOrder(orderRow: Record<string, unknown>) {
  const items = db
    .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
    .all(Number(orderRow.id)) as Array<Record<string, unknown>>;
  return { ...orderRow, items };
}

// ==================== AUTH ROUTES ====================

function getConfiguredAdminPasscode(): string {
  const raw = (process.env.TRUSTBITE_ADMIN_PASSCODE ?? '').trim();
  if (!raw || raw === '""' || raw === "''" || raw.startsWith('MY_')) {
    return '';
  }
  return raw;
}

app.get('/api/auth/status', (_req, res) => {
  const owner = db.prepare("SELECT id FROM users WHERE role = 'OWNER' LIMIT 1").get();
  const envPass = getConfiguredAdminPasscode();
  res.json({
    hasOwner: Boolean(owner),
    envPasscodeConfigured: envPass.length > 0,
  });
});

app.post('/api/auth/claim-owner', (req, res) => {
  const existingOwner = db.prepare("SELECT id FROM users WHERE role = 'OWNER' LIMIT 1").get();
  if (existingOwner) {
    res.status(409).json({ error: 'Owner account has already been claimed. Please sign in.' });
    return;
  }

  const { name, email, phone, password } = req.body as {
    name?: string;
    email?: string;
    phone?: string;
    password?: string;
  };

  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  const cleanPass = String(password || '');

  if (cleanName.length < 2 || !cleanEmail.includes('@') || cleanPass.length < 6) {
    res.status(400).json({ error: 'Provide a valid name, email, and password (min 6 characters).' });
    return;
  }

  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existingEmail) {
    res.status(409).json({ error: 'Email is already registered.' });
    return;
  }

  const hash = hashPassword(cleanPass);
  const ownerCode = 'SUP-001';
  const result = db
    .prepare(
      `INSERT INTO users (name, email, phone, password_hash, role, staff_code, permissions_json, active)
       VALUES (?, ?, ?, ?, 'OWNER', ?, ?, 1)`
    )
    .run(cleanName, cleanEmail, cleanPhone, hash, ownerCode, JSON.stringify(ALL_STAFF_PERMISSIONS));

  const userId = Number(result.lastInsertRowid);
  const token = signToken({
    userId,
    email: cleanEmail,
    name: cleanName,
    role: 'OWNER',
    staff_code: ownerCode,
    permissions: ALL_STAFF_PERMISSIONS,
  });

  res.status(201).json({
    token,
    user: {
      id: userId,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      role: 'OWNER' as UserRole,
      staff_code: ownerCode,
      permissions: ALL_STAFF_PERMISSIONS,
    },
  });
});

app.post('/api/auth/customer/register', (req, res) => {
  const { name, email, phone, password } = req.body as {
    name?: string;
    email?: string;
    phone?: string;
    password?: string;
  };

  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  const cleanPass = String(password || '');

  if (cleanName.length < 2 || !cleanEmail.includes('@') || cleanPass.length < 6) {
    res.status(400).json({ error: 'Please enter valid name, email, and password (min 6 chars).' });
    return;
  }

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const hash = hashPassword(cleanPass);
  const result = db
    .prepare(
      `INSERT INTO users (name, email, phone, password_hash, role, permissions_json, active)
       VALUES (?, ?, ?, ?, 'CUSTOMER', '[]', 1)`
    )
    .run(cleanName, cleanEmail, cleanPhone, hash);

  const userId = Number(result.lastInsertRowid);
  const token = signToken({
    userId,
    email: cleanEmail,
    name: cleanName,
    role: 'CUSTOMER',
    permissions: [],
  });

  res.status(201).json({
    token,
    user: {
      id: userId,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      role: 'CUSTOMER' as UserRole,
      permissions: [],
    },
  });
});

app.post('/api/auth/customer/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');

  const user = db
    .prepare("SELECT * FROM users WHERE email = ? AND role = 'CUSTOMER'")
    .get(cleanEmail) as Record<string, unknown> | undefined;

  if (!user || !verifyPassword(cleanPass, String(user.password_hash))) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (!user.active) {
    res.status(403).json({ error: 'Account is inactive.' });
    return;
  }

  const token = signToken({
    userId: Number(user.id),
    email: String(user.email),
    name: String(user.name),
    role: 'CUSTOMER',
    permissions: [],
  });

  res.json({
    token,
    user: {
      id: Number(user.id),
      name: String(user.name),
      email: String(user.email),
      phone: String(user.phone || ''),
      role: 'CUSTOMER' as UserRole,
      permissions: [],
    },
  });
});

app.post('/api/auth/staff/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');

  const envPass = getConfiguredAdminPasscode();
  if (envPass.length > 0 && cleanPass === envPass) {
    let owner = db.prepare("SELECT * FROM users WHERE role = 'OWNER' LIMIT 1").get() as
      | Record<string, unknown>
      | undefined;
    if (!owner) {
      const targetEmail = cleanEmail.includes('@') ? cleanEmail : 'owner@trustbite.in';
      const hash = hashPassword(envPass);
      const inserted = db
        .prepare(
          `INSERT INTO users (name, email, phone, password_hash, role, staff_code, permissions_json, active)
           VALUES ('Restaurant Owner', ?, '', ?, 'OWNER', 'SUP-001', ?, 1)`
        )
        .run(targetEmail, hash, JSON.stringify(ALL_STAFF_PERMISSIONS));
      owner = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(inserted.lastInsertRowid)) as Record<
        string,
        unknown
      >;
    }
    const staffCode = String(owner.staff_code || 'SUP-001');
    const token = signToken({
      userId: Number(owner.id),
      email: String(owner.email),
      name: String(owner.name),
      role: 'OWNER',
      staff_code: staffCode,
      permissions: ALL_STAFF_PERMISSIONS,
    });
    res.json({
      token,
      user: {
        id: Number(owner.id),
        name: String(owner.name),
        email: String(owner.email),
        phone: String(owner.phone || ''),
        role: 'OWNER' as UserRole,
        staff_code: staffCode,
        permissions: ALL_STAFF_PERMISSIONS,
      },
    });
    return;
  }

  const user = db
    .prepare("SELECT * FROM users WHERE email = ? AND role IN ('OWNER', 'SUPERVISOR', 'STAFF')")
    .get(cleanEmail) as Record<string, unknown> | undefined;

  if (!user || !verifyPassword(cleanPass, String(user.password_hash))) {
    res.status(401).json({ error: 'Invalid staff credentials.' });
    return;
  }
  if (!user.active) {
    res.status(403).json({ error: 'This staff account has been deactivated by the owner.' });
    return;
  }

  const role = String(user.role) as UserRole;
  if (role === 'SUPERVISOR') {
    res.status(403).json({
      error: 'Supervisor accounts must sign in through the Supervisor Portal using Supervisor ID & Password.',
    });
    return;
  }

  let perms: StaffPermission[] = [];
  if (role === 'OWNER') {
    perms = ALL_STAFF_PERMISSIONS;
  } else {
    try {
      perms = (JSON.parse(String(user.permissions_json || '[]')) as StaffPermission[]).filter((p) =>
        STANDARD_STAFF_PERMISSIONS.includes(p)
      );
    } catch {
      perms = [];
    }
  }

  const staffCode = String(user.staff_code || '');
  const token = signToken({
    userId: Number(user.id),
    email: String(user.email),
    name: String(user.name),
    role,
    staff_code: staffCode,
    permissions: perms,
  });

  res.json({
    token,
    user: {
      id: Number(user.id),
      name: String(user.name),
      email: String(user.email),
      phone: String(user.phone || ''),
      role,
      staff_code: staffCode,
      permissions: perms,
    },
  });
});

app.post('/api/auth/supervisor/login', (req, res) => {
  const { supervisorId, password } = req.body as { supervisorId?: string; password?: string };
  const cleanId = String(supervisorId || '').trim();
  const cleanPass = String(password || '');

  if (!cleanId || !cleanPass) {
    res.status(400).json({ error: 'Supervisor ID and password are required.' });
    return;
  }

  const matched = db
    .prepare('SELECT * FROM users WHERE UPPER(staff_code) = UPPER(?) OR LOWER(email) = LOWER(?) LIMIT 1')
    .get(cleanId, cleanId) as Record<string, unknown> | undefined;

  if (!matched || !verifyPassword(cleanPass, String(matched.password_hash))) {
    res.status(401).json({ error: 'Invalid Supervisor ID or password.' });
    return;
  }
  if (!matched.active) {
    res.status(403).json({ error: 'This supervisor account has been deactivated.' });
    return;
  }

  const role = String(matched.role) as UserRole;
  if (role !== 'SUPERVISOR' && role !== 'OWNER') {
    res.status(403).json({
      error: 'Access denied: Supervisor Portal cannot be accessed by other staff. A Supervisor ID and password are required.',
    });
    return;
  }

  let perms: StaffPermission[] = [];
  if (role === 'OWNER') {
    perms = ALL_STAFF_PERMISSIONS;
  } else {
    try {
      perms = JSON.parse(String(matched.permissions_json || '[]')) as StaffPermission[];
    } catch {
      perms = [];
    }
    if (!perms.includes('verify_records')) {
      perms.push('verify_records');
    }
  }

  const staffCode = String(matched.staff_code || '');
  const token = signToken({
    userId: Number(matched.id),
    email: String(matched.email),
    name: String(matched.name),
    role,
    staff_code: staffCode,
    permissions: perms,
  });

  res.json({
    token,
    user: {
      id: Number(matched.id),
      name: String(matched.name),
      email: String(matched.email),
      phone: String(matched.phone || ''),
      role,
      staff_code: staffCode,
      permissions: perms,
    },
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser });
});

// ==================== OWNER STAFF MANAGEMENT ====================

app.get('/api/staff/users', requireAuth, requireRole(['OWNER']), (_req, res) => {
  const rows = db
    .prepare(
      "SELECT id, name, email, phone, role, staff_code, permissions_json, active, created_at FROM users WHERE role IN ('OWNER', 'SUPERVISOR', 'STAFF') ORDER BY CASE role WHEN 'OWNER' THEN 3 WHEN 'SUPERVISOR' THEN 2 ELSE 1 END DESC, id ASC"
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    users: rows.map((r) => ({
      ...r,
      staff_code: String(r.staff_code || ''),
      active: Boolean(r.active),
      permissions: JSON.parse(String(r.permissions_json || '[]')),
    })),
  });
});

app.post('/api/staff/users', requireAuth, requireRole(['OWNER']), (req, res) => {
  const { name, email, phone, password, role, permissions, staff_code } = req.body as {
    name?: string;
    email?: string;
    phone?: string;
    password?: string;
    role?: 'STAFF' | 'SUPERVISOR';
    permissions?: StaffPermission[];
    staff_code?: string;
  };

  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  const cleanPass = String(password || '');
  const targetRole: 'STAFF' | 'SUPERVISOR' = role === 'SUPERVISOR' ? 'SUPERVISOR' : 'STAFF';

  let validPerms: StaffPermission[] = Array.isArray(permissions)
    ? permissions.filter((p) =>
        targetRole === 'SUPERVISOR'
          ? ALL_STAFF_PERMISSIONS.includes(p)
          : STANDARD_STAFF_PERMISSIONS.includes(p)
      )
    : [];
  if (targetRole === 'SUPERVISOR' && !validPerms.includes('verify_records')) {
    validPerms.push('verify_records');
  } else if (targetRole === 'STAFF') {
    validPerms = validPerms.filter((p) => p !== 'verify_records');
  }

  if (cleanName.length < 2 || !cleanEmail.includes('@') || cleanPass.length < 6) {
    res.status(400).json({ error: 'Name, valid email, and password (min 6 chars) are required.' });
    return;
  }

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (exists) {
    res.status(409).json({ error: 'A user with this email already exists.' });
    return;
  }

  let assignedCode = '';
  if (targetRole === 'SUPERVISOR') {
    const requestedCode = String(staff_code || '').trim().toUpperCase();
    if (requestedCode) {
      const codeExists = db
        .prepare('SELECT id FROM users WHERE UPPER(staff_code) = UPPER(?)')
        .get(requestedCode);
      if (codeExists) {
        res.status(409).json({ error: `Supervisor ID "${requestedCode}" is already assigned.` });
        return;
      }
      assignedCode = requestedCode;
    } else {
      const supCount = (
        db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'SUPERVISOR'").get() as { c: number }
      ).c;
      let seq = 101 + supCount;
      while (db.prepare('SELECT id FROM users WHERE UPPER(staff_code) = UPPER(?)').get(`SUP-${seq}`)) {
        seq += 1;
      }
      assignedCode = `SUP-${seq}`;
    }
  }

  const hash = hashPassword(cleanPass);
  const result = db
    .prepare(
      `INSERT INTO users (name, email, phone, password_hash, role, staff_code, permissions_json, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(cleanName, cleanEmail, cleanPhone, hash, targetRole, assignedCode, JSON.stringify(validPerms));

  res.status(201).json({ id: Number(result.lastInsertRowid), staff_code: assignedCode });
});

app.patch('/api/staff/users/:id', requireAuth, requireRole(['OWNER']), (req, res) => {
  const targetId = Number(req.params.id);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as
    | Record<string, unknown>
    | undefined;
  if (!target || (target.role !== 'STAFF' && target.role !== 'SUPERVISOR')) {
    res.status(404).json({ error: 'Staff or supervisor account not found.' });
    return;
  }

  const { permissions, active, name, role, staff_code, password } = req.body as {
    permissions?: StaffPermission[];
    active?: boolean;
    name?: string;
    role?: 'STAFF' | 'SUPERVISOR';
    staff_code?: string;
    password?: string;
  };

  const nextName = name !== undefined ? String(name).trim() || String(target.name) : String(target.name);
  const nextActive = active !== undefined ? (active ? 1 : 0) : Number(target.active);
  const nextRole =
    role === 'SUPERVISOR' || role === 'STAFF' ? role : (String(target.role) as 'STAFF' | 'SUPERVISOR');

  let permsArr = Array.isArray(permissions)
    ? permissions.filter((p) =>
        nextRole === 'SUPERVISOR'
          ? ALL_STAFF_PERMISSIONS.includes(p)
          : STANDARD_STAFF_PERMISSIONS.includes(p)
      )
    : (JSON.parse(String(target.permissions_json || '[]')) as StaffPermission[]);

  if (nextRole === 'SUPERVISOR' && !permsArr.includes('verify_records')) {
    permsArr = [...permsArr, 'verify_records'];
  } else if (nextRole === 'STAFF') {
    permsArr = permsArr.filter((p) => p !== 'verify_records');
  }

  let nextCode = String(target.staff_code || '');
  if (nextRole === 'STAFF') {
    nextCode = '';
  } else if (staff_code !== undefined) {
    const cleanCode = String(staff_code).trim().toUpperCase();
    if (cleanCode) {
      const codeConflict = db
        .prepare('SELECT id FROM users WHERE UPPER(staff_code) = UPPER(?) AND id != ?')
        .get(cleanCode, targetId);
      if (codeConflict) {
        res.status(409).json({ error: `Supervisor ID "${cleanCode}" is already in use.` });
        return;
      }
      nextCode = cleanCode;
    }
  } else if (!nextCode) {
    let seq = 100 + targetId;
    while (db.prepare('SELECT id FROM users WHERE UPPER(staff_code) = UPPER(?)').get(`SUP-${seq}`)) {
      seq += 1;
    }
    nextCode = `SUP-${seq}`;
  }

  const nextHash =
    password && String(password).length >= 6 ? hashPassword(String(password)) : String(target.password_hash);

  db.prepare(
    'UPDATE users SET name = ?, active = ?, role = ?, staff_code = ?, password_hash = ?, permissions_json = ? WHERE id = ?'
  ).run(nextName, nextActive, nextRole, nextCode, nextHash, JSON.stringify(permsArr), targetId);

  res.json({ ok: true, staff_code: nextCode });
});

// ==================== SECURE STAFF IMAGE UPLOAD ====================

app.post(
  '/api/staff/upload',
  requireAuth,
  requireRole(['STAFF', 'SUPERVISOR', 'OWNER']),
  (req, res) => {
    const { dataUrl } = req.body as { dataUrl?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Image payload is required.' });
      return;
    }

    const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
    if (!match) {
      res.status(400).json({ error: 'Unsupported image format. Use PNG, JPEG, WEBP, or GIF.' });
      return;
    }

    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > 3 * 1024 * 1024) {
      res.status(400).json({ error: 'Image size must be under 3 MB.' });
      return;
    }

    const filename = `${crypto.randomUUID()}.${ext}`;
    const resolvedPath = path.resolve(uploadsDir, filename);
    if (!resolvedPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    fs.writeFileSync(resolvedPath, buf);
    res.status(201).json({ url: `/uploads/${filename}` });
  }
);

// ==================== PUBLIC MENU & TRANSPARENCY ====================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, wsClients: getActiveWsCount() });
});

app.get('/api/menu', optionalAuth, (req: AuthenticatedRequest, res) => {
  res.json(buildMenuPayload(isSupervisorOrOwner(req.authUser)));
});

app.get('/api/transparency', optionalAuth, (req: AuthenticatedRequest, res) => {
  res.json(buildTransparencyPayload(isSupervisorOrOwner(req.authUser)));
});

// ==================== CUSTOMER ORDERS & LIVE TRACKING ====================

app.post('/api/orders', optionalAuth, (req: AuthenticatedRequest, res) => {
  const { customer_name, customer_phone, order_type, table_or_address, payment_method, notes, items } =
    req.body as {
      customer_name?: string;
      customer_phone?: string;
      order_type?: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
      table_or_address?: string;
      payment_method?: string;
      notes?: string;
      items?: Array<{ dish_id: number; quantity: number }>;
    };

  const cleanName = String(customer_name || req.authUser?.name || '').trim();
  const cleanPhone = String(customer_phone || '').trim();
  const cleanType = order_type === 'TAKEAWAY' || order_type === 'DELIVERY' ? order_type : 'DINE_IN';
  const cleanDest = String(table_or_address || '').trim();
  const cleanMethod = String(payment_method || 'UPI / Pay at Counter').trim();
  const cleanNotes = String(notes || '').trim();

  if (cleanName.length < 2 || cleanPhone.length < 6 || !cleanDest) {
    res.status(400).json({ error: 'Customer name, phone number, and table/address are required.' });
    return;
  }
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Order must contain at least one dish.' });
    return;
  }

  let subtotal = 0;
  let gstAmount = 0;
  let packagingFee = 0;

  const validatedLines: Array<{
    dish_id: number;
    dish_name_en: string;
    dish_name_hi: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }> = [];

  for (const line of items) {
    const qty = Math.floor(Number(line.quantity));
    if (!Number.isFinite(qty) || qty <= 0 || qty > 50) {
      res.status(400).json({ error: 'Invalid item quantity.' });
      return;
    }
    const dish = db.prepare('SELECT * FROM dishes WHERE id = ?').get(Number(line.dish_id)) as
      | Record<string, unknown>
      | undefined;
    if (!dish) {
      res.status(404).json({ error: 'One or more selected dishes do not exist.' });
      return;
    }
    if (!dish.available) {
      res.status(400).json({ error: `${String(dish.name_en)} is currently unavailable.` });
      return;
    }

    const unitPrice = Number(dish.base_price);
    const lineTotal = Math.round(unitPrice * qty * 100) / 100;
    subtotal += lineTotal;
    gstAmount += lineTotal * (Number(dish.gst_percent) / 100);
    if (cleanType !== 'DINE_IN') {
      packagingFee += Number(dish.packaging_charge) * qty;
    }

    validatedLines.push({
      dish_id: Number(dish.id),
      dish_name_en: String(dish.name_en),
      dish_name_hi: String(dish.name_hi),
      quantity: qty,
      unit_price: unitPrice,
      line_total: lineTotal,
    });
  }

  subtotal = Math.round(subtotal * 100) / 100;
  gstAmount = Math.round(gstAmount * 100) / 100;
  packagingFee = Math.round(packagingFee * 100) / 100;
  const totalAmount = Math.round((subtotal + gstAmount + packagingFee) * 100) / 100;

  const lastRow = db.prepare('SELECT MAX(id) as maxId FROM orders').get() as { maxId: number | null };
  const nextNum = 1043 + Number(lastRow.maxId || 0);
  const orderCode = `TB-${nextNum}`;

  const customerId = req.authUser?.role === 'CUSTOMER' ? req.authUser.userId : null;
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);

  db.exec('BEGIN');
  let orderId = 0;
  try {
    const resOrder = db
      .prepare(
        `INSERT INTO orders (
          order_code, customer_id, customer_name, customer_phone, order_type, table_or_address,
          status, subtotal, gst_amount, packaging_fee, total_amount, payment_method, payment_status,
          notes, rejection_reason, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'PLACED', ?, ?, ?, ?, ?, 'PAID', ?, '', ?, ?)`
      )
      .run(
        orderCode,
        customerId,
        cleanName,
        cleanPhone,
        cleanType,
        cleanDest,
        subtotal,
        gstAmount,
        packagingFee,
        totalAmount,
        cleanMethod,
        cleanNotes,
        nowStr,
        nowStr
      );

    orderId = Number(resOrder.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO order_items (order_id, dish_id, dish_name_en, dish_name_hi, quantity, unit_price, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const item of validatedLines) {
      insertItem.run(
        orderId,
        item.dish_id,
        item.dish_name_en,
        item.dish_name_hi,
        item.quantity,
        item.unit_price,
        item.line_total
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const createdRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<
    string,
    unknown
  >;
  const hydrated = hydrateOrder(createdRow);

  broadcastEvent('order:created', hydrated);
  res.status(201).json({ order: hydrated });
});

app.get('/api/orders/track/:orderCode', optionalAuth, (req: AuthenticatedRequest, res) => {
  const code = String(req.params.orderCode || '').trim().toUpperCase();
  const row = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(code) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Order code not found.' });
    return;
  }

  const isStaff =
    req.authUser?.role === 'OWNER' ||
    req.authUser?.role === 'SUPERVISOR' ||
    req.authUser?.role === 'STAFF';
  const isOwnerCustomer = req.authUser?.userId && req.authUser.userId === Number(row.customer_id);
  const safeRow =
    isStaff || isOwnerCustomer
      ? row
      : {
          ...row,
          customer_name: maskName(String(row.customer_name)),
          customer_phone: maskPhone(String(row.customer_phone)),
          table_or_address: row.order_type === 'DELIVERY' ? 'Delivery Address Verified' : row.table_or_address,
        };

  res.json({ order: hydrateOrder(safeRow) });
});

app.get('/api/orders/my', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC')
    .all(req.authUser!.userId) as Array<Record<string, unknown>>;
  res.json({ orders: rows.map(hydrateOrder) });
});

// ==================== CUSTOMER REVIEWS & COMPLAINTS ====================

app.post('/api/reviews', optionalAuth, (req: AuthenticatedRequest, res) => {
  const {
    order_code,
    dish_id,
    customer_name,
    taste_rating,
    quality_rating,
    hygiene_rating,
    service_rating,
    value_rating,
    comment,
  } = req.body as {
    order_code?: string;
    dish_id?: number | null;
    customer_name?: string;
    taste_rating?: number;
    quality_rating?: number;
    hygiene_rating?: number;
    service_rating?: number;
    value_rating?: number;
    comment?: string;
  };

  const ratings = [taste_rating, quality_rating, hygiene_rating, service_rating, value_rating].map(Number);
  if (ratings.some((r) => !Number.isFinite(r) || r < 1 || r > 5)) {
    res.status(400).json({ error: 'All five ratings must be between 1 and 5.' });
    return;
  }
  const cleanComment = String(comment || '').trim();
  if (cleanComment.length < 4) {
    res.status(400).json({ error: 'Please write a brief review comment.' });
    return;
  }

  let matchedOrderId: number | null = null;
  let verifiedOrder = 0;
  let resolvedName = String(customer_name || req.authUser?.name || 'Guest').trim();

  if (order_code && order_code.trim()) {
    const order = db
      .prepare('SELECT id, customer_name FROM orders WHERE order_code = ?')
      .get(order_code.trim().toUpperCase()) as { id: number; customer_name: string } | undefined;
    if (order) {
      matchedOrderId = order.id;
      verifiedOrder = 1;
      resolvedName = order.customer_name;
    }
  } else if (req.authUser) {
    const latestOrder = db
      .prepare('SELECT id FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 1')
      .get(req.authUser.userId) as { id: number } | undefined;
    if (latestOrder) {
      matchedOrderId = latestOrder.id;
      verifiedOrder = 1;
    }
  }

  const displayName = maskName(resolvedName);
  const resInsert = db
    .prepare(
      `INSERT INTO reviews (
        order_id, customer_id, customer_display_name, dish_id,
        taste_rating, quality_rating, hygiene_rating, service_rating, value_rating,
        comment, verified_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      matchedOrderId,
      req.authUser?.userId ?? null,
      displayName,
      dish_id ? Number(dish_id) : null,
      ratings[0],
      ratings[1],
      ratings[2],
      ratings[3],
      ratings[4],
      cleanComment,
      verifiedOrder
    );

  broadcastEvent('feedback:updated', { reviewId: Number(resInsert.lastInsertRowid) });
  res.status(201).json({ id: Number(resInsert.lastInsertRowid), verified_order: Boolean(verifiedOrder) });
});

app.post('/api/complaints', optionalAuth, (req: AuthenticatedRequest, res) => {
  const { order_code, customer_name, category, subject, description } = req.body as {
    order_code?: string;
    customer_name?: string;
    category?: string;
    subject?: string;
    description?: string;
  };

  const cleanSubject = String(subject || '').trim();
  const cleanDesc = String(description || '').trim();
  const cleanCat = String(category || 'Food Quality').trim();
  if (cleanSubject.length < 3 || cleanDesc.length < 6) {
    res.status(400).json({ error: 'Please provide a complaint subject and description.' });
    return;
  }

  let matchedOrderId: number | null = null;
  let resolvedName = String(customer_name || req.authUser?.name || 'Guest').trim();
  if (order_code && order_code.trim()) {
    const order = db
      .prepare('SELECT id, customer_name FROM orders WHERE order_code = ?')
      .get(order_code.trim().toUpperCase()) as { id: number; customer_name: string } | undefined;
    if (order) {
      matchedOrderId = order.id;
      resolvedName = order.customer_name;
    }
  }

  const resComp = db
    .prepare(
      `INSERT INTO complaints (
        order_id, customer_id, customer_display_name, category, subject, description, status
      ) VALUES (?, ?, ?, ?, ?, ?, 'OPEN')`
    )
    .run(
      matchedOrderId,
      req.authUser?.userId ?? null,
      maskName(resolvedName),
      cleanCat,
      cleanSubject,
      cleanDesc
    );

  broadcastEvent('feedback:updated', { complaintId: Number(resComp.lastInsertRowid) });
  res.status(201).json({ id: Number(resComp.lastInsertRowid) });
});

// ==================== STAFF ORDER MANAGEMENT ====================

app.get('/api/staff/orders', requireAuth, requirePermission('manage_orders'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM orders ORDER BY id DESC').all() as Array<
    Record<string, unknown>
  >;
  res.json({ orders: rows.map(hydrateOrder) });
});

app.patch('/api/staff/orders/:id/status', requireAuth, requirePermission('manage_orders'), (req, res) => {
  const orderId = Number(req.params.id);
  const { status, rejection_reason } = req.body as { status?: string; rejection_reason?: string };
  const validStatuses = ['CONFIRMED', 'PREPARING', 'READY', 'COMPLETED', 'REJECTED'];
  if (!status || !validStatuses.includes(status)) {
    res.status(400).json({ error: 'Invalid order status.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const reason = status === 'REJECTED' ? String(rejection_reason || 'Item unavailable').trim() : '';

  db.prepare('UPDATE orders SET status = ?, rejection_reason = ?, updated_at = ? WHERE id = ?').run(
    status,
    reason,
    nowStr,
    orderId
  );

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<
    string,
    unknown
  >;
  const hydrated = hydrateOrder(updated);
  broadcastEvent('order:updated', hydrated);
  res.json({ order: hydrated });
});

// ==================== STAFF MENU MANAGEMENT ====================

app.post('/api/staff/dishes', requireAuth, requirePermission('manage_menu'), (req: AuthenticatedRequest, res) => {
  const body = req.body as Record<string, unknown>;
  const nameEn = String(body.name_en || '').trim();
  const nameHi = String(body.name_hi || nameEn).trim();
  const basePrice = Number(body.base_price);
  const catId = Number(body.category_id);

  if (!nameEn || !Number.isFinite(basePrice) || basePrice <= 0 || !Number.isFinite(catId)) {
    res.status(400).json({ error: 'Dish name, category, and positive price are required.' });
    return;
  }

  const isSup = isSupervisorOrOwner(req.authUser);
  const hasCustomImage = Boolean(body.image_url && String(body.image_url).trim().length > 0);
  const imageVerified = isSup || !hasCustomImage ? 1 : 0;
  const verifiedBy = isSup ? req.authUser!.name : '';
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const photoUploadedAt = hasCustomImage ? nowStr : '';

  const result = db
    .prepare(
      `INSERT INTO dishes (
        category_id, name_en, name_hi, description_en, description_hi,
        base_price, gst_percent, packaging_charge, image_url, available, is_veg, is_vegan,
        serving_weight_g, pieces_per_serving, standardized_serving_label,
        cooking_method, prep_style, cooking_oil_en, cooking_oil_hi,
        uses_frozen, added_sugar, artificial_color, diet_tags_json, image_verified, verified_by, photo_uploaded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      catId,
      nameEn,
      nameHi,
      String(body.description_en || ''),
      String(body.description_hi || body.description_en || ''),
      basePrice,
      Number(body.gst_percent ?? 5),
      Number(body.packaging_charge ?? 12),
      String(body.image_url || ''),
      body.available === false ? 0 : 1,
      body.is_veg === false ? 0 : 1,
      body.is_vegan ? 1 : 0,
      Number(body.serving_weight_g || 250),
      String(body.pieces_per_serving || '1 bowl'),
      String(body.standardized_serving_label || '1 standard serving'),
      String(body.cooking_method || 'Boiled'),
      String(body.prep_style || 'Freshly Prepared · Cooked to Order'),
      String(body.cooking_oil_en || 'Cold-Pressed Groundnut Oil'),
      String(body.cooking_oil_hi || 'कोल्ड-प्रेस्ड मूंगफली तेल'),
      body.uses_frozen ? 1 : 0,
      body.added_sugar ? 1 : 0,
      body.artificial_color ? 1 : 0,
      JSON.stringify(Array.isArray(body.diet_tags) ? body.diet_tags : []),
      imageVerified,
      verifiedBy,
      photoUploadedAt
    );

  const dishId = Number(result.lastInsertRowid);
  db.prepare(
    `INSERT INTO dish_nutrition (dish_id, calories, protein_g, carbs_g, total_fat_g, saturated_fat_g, sugar_g, sodium_mg, fiber_g, allergens_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    dishId,
    Number(body.calories ?? 250),
    Number(body.protein_g ?? 8),
    Number(body.carbs_g ?? 35),
    Number(body.total_fat_g ?? 8),
    Number(body.saturated_fat_g ?? 2),
    Number(body.sugar_g ?? 3),
    Number(body.sodium_mg ?? 400),
    Number(body.fiber_g ?? 4),
    JSON.stringify(Array.isArray(body.allergens) ? body.allergens : [])
  );

  if (Array.isArray(body.ingredient_ids)) {
    const insLink = db.prepare(
      'INSERT INTO dish_ingredients (dish_id, ingredient_id, quantity_label_en, quantity_label_hi) VALUES (?, ?, ?, ?)'
    );
    for (const ingId of body.ingredient_ids) {
      insLink.run(dishId, Number(ingId), 'Standard recipe portion', 'मानक रेसिपी मात्रा');
    }
  }

  broadcastEvent('menu:updated', { dishId });
  res.status(201).json({ id: dishId, image_verified: Boolean(imageVerified) });
});

app.patch('/api/staff/dishes/:id', requireAuth, requirePermission('manage_menu'), (req: AuthenticatedRequest, res) => {
  const dishId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM dishes WHERE id = ?').get(dishId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Dish not found.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const isSup = isSupervisorOrOwner(req.authUser);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const imageChanged = body.image_url !== undefined && String(body.image_url) !== String(existing.image_url);
  const nextImageVerified = imageChanged ? (isSup ? 1 : 0) : Number(existing.image_verified ?? 1);
  const nextVerifiedBy = imageChanged ? (isSup ? req.authUser!.name : '') : String(existing.verified_by ?? '');
  const nextPhotoUploadedAt = imageChanged
    ? String(body.image_url || '').trim()
      ? nowStr
      : ''
    : String(existing.photo_uploaded_at || '');

  db.prepare(
    `UPDATE dishes SET
      name_en = ?, name_hi = ?, description_en = ?, description_hi = ?,
      base_price = ?, packaging_charge = ?, image_url = ?, available = ?, is_vegan = ?,
      serving_weight_g = ?, cooking_method = ?, prep_style = ?,
      added_sugar = ?, artificial_color = ?, diet_tags_json = ?, image_verified = ?, verified_by = ?, photo_uploaded_at = ?
     WHERE id = ?`
  ).run(
    body.name_en !== undefined ? String(body.name_en) : String(existing.name_en),
    body.name_hi !== undefined ? String(body.name_hi) : String(existing.name_hi),
    body.description_en !== undefined ? String(body.description_en) : String(existing.description_en),
    body.description_hi !== undefined ? String(body.description_hi) : String(existing.description_hi),
    body.base_price !== undefined ? Number(body.base_price) : Number(existing.base_price),
    body.packaging_charge !== undefined ? Number(body.packaging_charge) : Number(existing.packaging_charge),
    body.image_url !== undefined ? String(body.image_url) : String(existing.image_url),
    body.available !== undefined ? (body.available ? 1 : 0) : Number(existing.available),
    body.is_vegan !== undefined ? (body.is_vegan ? 1 : 0) : Number(existing.is_vegan),
    body.serving_weight_g !== undefined ? Number(body.serving_weight_g) : Number(existing.serving_weight_g),
    body.cooking_method !== undefined ? String(body.cooking_method) : String(existing.cooking_method),
    body.prep_style !== undefined ? String(body.prep_style) : String(existing.prep_style),
    body.added_sugar !== undefined ? (body.added_sugar ? 1 : 0) : Number(existing.added_sugar),
    body.artificial_color !== undefined ? (body.artificial_color ? 1 : 0) : Number(existing.artificial_color),
    Array.isArray(body.diet_tags) ? JSON.stringify(body.diet_tags) : String(existing.diet_tags_json),
    nextImageVerified,
    nextVerifiedBy,
    nextPhotoUploadedAt,
    dishId
  );

  if (body.calories !== undefined) {
    db.prepare(
      `UPDATE dish_nutrition SET calories = ?, protein_g = ?, carbs_g = ?, total_fat_g = ?,
       saturated_fat_g = ?, sugar_g = ?, sodium_mg = ?, fiber_g = ?, allergens_json = ? WHERE dish_id = ?`
    ).run(
      Number(body.calories),
      Number(body.protein_g ?? 0),
      Number(body.carbs_g ?? 0),
      Number(body.total_fat_g ?? 0),
      Number(body.saturated_fat_g ?? 0),
      Number(body.sugar_g ?? 0),
      Number(body.sodium_mg ?? 0),
      Number(body.fiber_g ?? 0),
      JSON.stringify(Array.isArray(body.allergens) ? body.allergens : []),
      dishId
    );
  }

  broadcastEvent('menu:updated', { dishId });
  res.json({ ok: true });
});

app.delete('/api/staff/dishes/:id', requireAuth, requirePermission('manage_menu'), (req, res) => {
  const dishId = Number(req.params.id);
  const usedInOrder = db.prepare('SELECT id FROM order_items WHERE dish_id = ? LIMIT 1').get(dishId);
  if (usedInOrder) {
    db.prepare('UPDATE dishes SET available = 0 WHERE id = ?').run(dishId);
    broadcastEvent('menu:updated', { dishId });
    res.json({ ok: true, softArchived: true });
    return;
  }
  db.prepare('DELETE FROM dishes WHERE id = ?').run(dishId);
  broadcastEvent('menu:updated', { dishId });
  res.json({ ok: true });
});

// ==================== STAFF INVENTORY & SUPPLIERS ====================

app.post('/api/staff/suppliers', requireAuth, requirePermission('manage_inventory'), (req, res) => {
  const { name, contact_phone, fssai_reg, location } = req.body as Record<string, string>;
  if (!name || !location) {
    res.status(400).json({ error: 'Supplier name and location are required.' });
    return;
  }
  const result = db
    .prepare('INSERT INTO suppliers (name, contact_phone, fssai_reg, location, verified) VALUES (?, ?, ?, ?, 1)')
    .run(name.trim(), String(contact_phone || '').trim(), String(fssai_reg || '').trim(), location.trim());
  broadcastEvent('inventory:updated', { supplierId: Number(result.lastInsertRowid) });
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

app.post('/api/staff/ingredients', requireAuth, requirePermission('manage_inventory'), (req: AuthenticatedRequest, res) => {
  const b = req.body as Record<string, unknown>;
  if (!b.name_en || !b.purchase_date || !b.expiry_date) {
    res.status(400).json({ error: 'Ingredient name, purchase date, and expiry date are required.' });
    return;
  }
  const isSup = isSupervisorOrOwner(req.authUser);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const status = isSup ? 'VERIFIED' : 'PENDING';
  const verifiedBy = isSup ? req.authUser!.name : '';
  const verifiedAt = isSup ? nowStr : '';

  const resIns = db
    .prepare(
      `INSERT INTO ingredients (
        name_en, name_hi, unit, stock_qty, min_threshold, purchase_date, expiry_date,
        storage_condition_en, storage_condition_hi, supplier_id, is_frozen,
        photo_url, photo_uploaded_at, verification_status, submitted_by, verified_by, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.name_en).trim(),
      String(b.name_hi || b.name_en).trim(),
      String(b.unit || 'kg'),
      Number(b.stock_qty ?? 10),
      Number(b.min_threshold ?? 3),
      String(b.purchase_date),
      String(b.expiry_date),
      String(b.storage_condition_en || 'Dry Steel Rack'),
      String(b.storage_condition_hi || b.storage_condition_en || 'सूखा स्टील रैक'),
      b.supplier_id ? Number(b.supplier_id) : null,
      b.is_frozen ? 1 : 0,
      String(b.photo_url || ''),
      String(b.photo_url || '').trim() ? nowStr : '',
      status,
      req.authUser!.name,
      verifiedBy,
      verifiedAt
    );

  broadcastEvent('inventory:updated', { ingredientId: Number(resIns.lastInsertRowid) });
  res.status(201).json({ id: Number(resIns.lastInsertRowid), verification_status: status });
});

app.patch('/api/staff/ingredients/:id', requireAuth, requirePermission('manage_inventory'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM ingredients WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Ingredient not found.' });
    return;
  }
  const b = req.body as Record<string, unknown>;
  const isSup = isSupervisorOrOwner(req.authUser);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const nextStatus = isSup ? 'VERIFIED' : 'PENDING';
  const nextPhotoUrl = b.photo_url !== undefined ? String(b.photo_url) : String(existing.photo_url ?? '');
  const photoChanged = b.photo_url !== undefined && nextPhotoUrl !== String(existing.photo_url ?? '');
  const nextPhotoUploadedAt = photoChanged
    ? nextPhotoUrl.trim()
      ? nowStr
      : ''
    : String(existing.photo_uploaded_at || '');

  const nextUnit =
    b.unit !== undefined && String(b.unit).trim()
      ? String(b.unit).trim()
      : String(existing.unit);

  db.prepare(
    `UPDATE ingredients SET
      stock_qty = ?, unit = ?, purchase_date = ?, expiry_date = ?, storage_condition_en = ?,
      photo_url = ?, photo_uploaded_at = ?, verification_status = ?, submitted_by = ?, verified_by = ?, verified_at = ?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.stock_qty !== undefined ? Number(b.stock_qty) : Number(existing.stock_qty),
    nextUnit,
    b.purchase_date !== undefined ? String(b.purchase_date) : String(existing.purchase_date),
    b.expiry_date !== undefined ? String(b.expiry_date) : String(existing.expiry_date),
    b.storage_condition_en !== undefined ? String(b.storage_condition_en) : String(existing.storage_condition_en),
    nextPhotoUrl,
    nextPhotoUploadedAt,
    nextStatus,
    req.authUser!.name,
    isSup ? req.authUser!.name : '',
    isSup ? nowStr : '',
    id
  );
  broadcastEvent('inventory:updated', { ingredientId: id });
  res.json({ ok: true, verification_status: nextStatus });
});

// ==================== STAFF HYGIENE, SAFETY, WASTE & FEEDBACK ====================

app.post('/api/staff/hygiene', requireAuth, requirePermission('manage_hygiene'), (req: AuthenticatedRequest, res) => {
  const b = req.body as Record<string, unknown>;
  if (!b.area_name_en || !b.cleaning_status) {
    res.status(400).json({ error: 'Area name and cleaning status are required.' });
    return;
  }
  const isSup = isSupervisorOrOwner(req.authUser);
  const capturedAt = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const status = isSup ? String(b.verification_status || 'VERIFIED') : 'PENDING';
  const source =
    isSup && b.verification_source === 'INDEPENDENTLY_VERIFIED'
      ? 'INDEPENDENTLY_VERIFIED'
      : 'RESTAURANT_RECORDED';
  const photoUrl = String(b.photo_url || '');
  const photoUploadedAt = photoUrl.trim() ? capturedAt : '';

  const result = db
    .prepare(
      `INSERT INTO hygiene_records (
        area_key, area_name_en, area_name_hi, photo_url, photo_uploaded_at, captured_at, gps_coords,
        cleaning_status, temp_celsius, verification_source, verification_status,
        inspector_notes_en, inspector_notes_hi, submitted_by, verified_by, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.area_key || 'cooking'),
      String(b.area_name_en),
      String(b.area_name_hi || b.area_name_en),
      photoUrl,
      photoUploadedAt,
      capturedAt,
      String(b.gps_coords || 'Auto-GPS Unavailable'),
      String(b.cleaning_status),
      b.temp_celsius !== undefined && b.temp_celsius !== '' ? Number(b.temp_celsius) : null,
      source,
      status,
      String(b.inspector_notes_en || ''),
      String(b.inspector_notes_hi || b.inspector_notes_en || ''),
      req.authUser!.name,
      isSup && status === 'VERIFIED' ? req.authUser!.name : '',
      isSup && status === 'VERIFIED' ? capturedAt : ''
    );

  broadcastEvent('hygiene:updated', { id: Number(result.lastInsertRowid) });
  res.status(201).json({ id: Number(result.lastInsertRowid), verification_status: status });
});

app.patch('/api/staff/hygiene/:id/status', requireAuth, requireSupervisor, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { verification_status, verification_source } = req.body as {
    verification_status?: string;
    verification_source?: string;
  };
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  db.prepare(
    `UPDATE hygiene_records SET
      verification_status = COALESCE(?, verification_status),
      verification_source = COALESCE(?, verification_source),
      verified_by = ?, verified_at = ?
     WHERE id = ?`
  ).run(verification_status || null, verification_source || null, req.authUser!.name, nowStr, id);
  broadcastEvent('hygiene:updated', { id });
  res.json({ ok: true });
});

app.patch('/api/staff/cleaning/:id', requireAuth, requirePermission('manage_hygiene'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { status } = req.body as { status?: string };
  const isSup = isSupervisorOrOwner(req.authUser);
  const requested = status || 'VERIFIED';
  if (requested === 'VERIFIED' && !isSup) {
    // Regular staff marks task done -> enters PENDING for Supervisor verification
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    db.prepare('UPDATE cleaning_checklists SET status = ?, last_completed_at = ?, completed_by = ? WHERE id = ?').run(
      'PENDING',
      nowStr,
      req.authUser!.name,
      id
    );
    broadcastEvent('hygiene:updated', { cleaningId: id });
    res.json({ ok: true, status: 'PENDING', requiresSupervisorVerification: true });
    return;
  }

  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  db.prepare('UPDATE cleaning_checklists SET status = ?, last_completed_at = ?, completed_by = ? WHERE id = ?').run(
    requested,
    nowStr,
    req.authUser!.name,
    id
  );
  broadcastEvent('hygiene:updated', { cleaningId: id });
  res.json({ ok: true, status: requested });
});

app.post('/api/staff/temperature', requireAuth, requirePermission('manage_hygiene'), (req: AuthenticatedRequest, res) => {
  const { unit_name_en, recorded_temp_c, target_range } = req.body as {
    unit_name_en?: string;
    recorded_temp_c?: number;
    target_range?: string;
  };
  if (!unit_name_en || recorded_temp_c === undefined) {
    res.status(400).json({ error: 'Unit name and temperature reading are required.' });
    return;
  }
  const isSup = isSupervisorOrOwner(req.authUser);
  const status = isSup ? 'VERIFIED' : 'PENDING';
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const result = db
    .prepare(
      `INSERT INTO temperature_logs (unit_name_en, unit_name_hi, recorded_temp_c, target_range, recorded_at, recorded_by, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(unit_name_en, unit_name_en, Number(recorded_temp_c), String(target_range || '1°C – 4°C'), nowStr, req.authUser!.name, status);
  broadcastEvent('hygiene:updated', { tempId: Number(result.lastInsertRowid) });
  res.status(201).json({ id: Number(result.lastInsertRowid), status });
});

app.post('/api/staff/certifications', requireAuth, requirePermission('manage_safety'), (req: AuthenticatedRequest, res) => {
  const b = req.body as Record<string, string>;
  if (!b.title_en || !b.registration_number || !b.valid_until) {
    res.status(400).json({ error: 'Title, registration number, and validity date are required.' });
    return;
  }
  const isSup = isSupervisorOrOwner(req.authUser);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const status = isSup ? String(b.verification_status || 'VERIFIED') : 'PENDING';
  const source =
    isSup && b.verification_source === 'INDEPENDENTLY_VERIFIED'
      ? 'INDEPENDENTLY_VERIFIED'
      : 'RESTAURANT_UPLOADED';

  const result = db
    .prepare(
      `INSERT INTO certifications (
        title_en, title_hi, doc_type, registration_number, issued_by, valid_from, valid_until,
        verification_source, verification_status, summary_en, summary_hi, photo_url, photo_uploaded_at, submitted_by, verified_by, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.title_en,
      b.title_hi || b.title_en,
      b.doc_type || 'Food Safety Record',
      b.registration_number,
      b.issued_by || 'Authorized Body',
      b.valid_from || new Date().toISOString().slice(0, 10),
      b.valid_until,
      source,
      status,
      b.summary_en || '',
      b.summary_hi || b.summary_en || '',
      b.photo_url || '',
      String(b.photo_url || '').trim() ? nowStr : '',
      req.authUser!.name,
      isSup ? req.authUser!.name : '',
      isSup ? nowStr : ''
    );
  broadcastEvent('safety:updated', { id: Number(result.lastInsertRowid) });
  res.status(201).json({ id: Number(result.lastInsertRowid), verification_status: status });
});

function computeWasteKgEquivalent(qty: number, unit: string, explicitKg?: unknown): number {
  const normalized = unit.trim().toLowerCase();
  if (normalized === 'kg' || normalized === 'l' || normalized === 'litre' || normalized === 'liters' || normalized === 'litres') {
    return Math.round(qty * 1000) / 1000;
  }
  if (normalized === 'g' || normalized === 'gm' || normalized === 'grams' || normalized === 'ml') {
    return Math.round((qty / 1000) * 1000) / 1000;
  }
  const fallback = Number(explicitKg);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
}

app.post('/api/staff/wastage', requireAuth, requirePermission('manage_waste'), (req: AuthenticatedRequest, res) => {
  const b = req.body as Record<string, unknown>;
  const rawQty = b.quantity !== undefined ? Number(b.quantity) : Number(b.quantity_kg);
  const unit = String(b.unit || 'kg').trim() || 'kg';
  if (!b.item_name_en || !Number.isFinite(rawQty) || rawQty <= 0) {
    res.status(400).json({ error: 'Item name and a positive quantity are required.' });
    return;
  }
  const quantityKg = computeWasteKgEquivalent(rawQty, unit, b.quantity_kg);
  const isSup = isSupervisorOrOwner(req.authUser);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const status = isSup ? 'VERIFIED' : 'PENDING';
  const photoUrl = String(b.photo_url || '');

  const result = db
    .prepare(
      `INSERT INTO food_wastage (
        date, item_name_en, item_name_hi, category, quantity_kg, quantity, unit, reason_en, reason_hi,
        disposal_method_en, disposal_method_hi, recorded_by, photo_url, photo_uploaded_at, verification_status, verified_by, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.date || new Date().toISOString().slice(0, 10)),
      String(b.item_name_en),
      String(b.item_name_hi || b.item_name_en),
      String(b.category || 'PREPARED_LEFTOVER'),
      quantityKg,
      rawQty,
      unit,
      String(b.reason_en || 'Closing batch disposal'),
      String(b.reason_hi || b.reason_en || 'समापन बैच निस्तारण'),
      String(b.disposal_method_en || 'Municipal Organic Compost'),
      String(b.disposal_method_hi || b.disposal_method_en || 'जैविक खाद'),
      req.authUser!.name,
      photoUrl,
      photoUrl.trim() ? nowStr : '',
      status,
      isSup ? req.authUser!.name : '',
      isSup ? nowStr : ''
    );
  broadcastEvent('waste:updated', { id: Number(result.lastInsertRowid) });
  res.status(201).json({ id: Number(result.lastInsertRowid), verification_status: status });
});

app.patch('/api/staff/wastage/:id', requireAuth, requirePermission('manage_waste'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM food_wastage WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Wastage record not found.' });
    return;
  }
  const b = req.body as Record<string, unknown>;
  const nextQty =
    b.quantity !== undefined
      ? Number(b.quantity)
      : b.quantity_kg !== undefined
      ? Number(b.quantity_kg)
      : Number(existing.quantity || existing.quantity_kg);
  if (!Number.isFinite(nextQty) || nextQty <= 0) {
    res.status(400).json({ error: 'A positive quantity is required.' });
    return;
  }
  const nextUnit =
    b.unit !== undefined && String(b.unit).trim()
      ? String(b.unit).trim()
      : String(existing.unit || 'kg');
  const nextQtyKg = computeWasteKgEquivalent(nextQty, nextUnit, b.quantity_kg);
  const isSup = isSupervisorOrOwner(req.authUser);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const nextStatus = isSup ? 'VERIFIED' : 'PENDING';

  db.prepare(
    `UPDATE food_wastage SET
      quantity = ?, unit = ?, quantity_kg = ?,
      verification_status = ?, verified_by = ?, verified_at = ?
     WHERE id = ?`
  ).run(
    nextQty,
    nextUnit,
    nextQtyKg,
    nextStatus,
    isSup ? req.authUser!.name : '',
    isSup ? nowStr : '',
    id
  );
  broadcastEvent('waste:updated', { id });
  res.json({ ok: true, verification_status: nextStatus });
});

// ==================== SUPERVISOR SPECIAL-ACCESS VERIFICATION & PHOTO REMOVAL ROUTES ====================

function tryDeleteUploadedFile(photoUrl: string): void {
  if (!photoUrl || !photoUrl.startsWith('/uploads/')) return;
  const filename = path.basename(photoUrl);
  if (!filename) return;
  const resolvedPath = path.resolve(uploadsDir, filename);
  if (!resolvedPath.startsWith(uploadsDir + path.sep)) return;
  if (fs.existsSync(resolvedPath)) {
    try {
      fs.unlinkSync(resolvedPath);
    } catch {
      // Ignore unlink failure if already removed
    }
  }
}

app.delete('/api/staff/photo/:kind/:id', requireAuth, requireSupervisor, (req: AuthenticatedRequest, res) => {
  const kind = String(req.params.kind || '').toLowerCase();
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid record ID.' });
    return;
  }

  if (kind === 'hygiene') {
    const row = db.prepare('SELECT photo_url FROM hygiene_records WHERE id = ?').get(id) as
      | { photo_url?: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Hygiene record not found.' });
      return;
    }
    tryDeleteUploadedFile(String(row.photo_url || ''));
    db.prepare(
      "UPDATE hygiene_records SET photo_url = '', photo_uploaded_at = '', verified_by = ?, verified_at = ? WHERE id = ?"
    ).run(req.authUser!.name, new Date().toISOString().replace('T', ' ').slice(0, 16), id);
    broadcastEvent('hygiene:updated', { id });
    res.json({ ok: true });
    return;
  }

  if (kind === 'dish') {
    const row = db.prepare('SELECT image_url FROM dishes WHERE id = ?').get(id) as
      | { image_url?: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Dish not found.' });
      return;
    }
    tryDeleteUploadedFile(String(row.image_url || ''));
    db.prepare("UPDATE dishes SET image_url = '', photo_uploaded_at = '', image_verified = 1, verified_by = ? WHERE id = ?").run(
      req.authUser!.name,
      id
    );
    broadcastEvent('menu:updated', { dishId: id });
    res.json({ ok: true });
    return;
  }

  if (kind === 'ingredient') {
    const row = db.prepare('SELECT photo_url FROM ingredients WHERE id = ?').get(id) as
      | { photo_url?: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Ingredient not found.' });
      return;
    }
    tryDeleteUploadedFile(String(row.photo_url || ''));
    db.prepare("UPDATE ingredients SET photo_url = '', photo_uploaded_at = '', verified_by = ? WHERE id = ?").run(
      req.authUser!.name,
      id
    );
    broadcastEvent('inventory:updated', { ingredientId: id });
    res.json({ ok: true });
    return;
  }

  if (kind === 'wastage') {
    const row = db.prepare('SELECT photo_url FROM food_wastage WHERE id = ?').get(id) as
      | { photo_url?: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Wastage record not found.' });
      return;
    }
    tryDeleteUploadedFile(String(row.photo_url || ''));
    db.prepare("UPDATE food_wastage SET photo_url = '', photo_uploaded_at = '', verified_by = ? WHERE id = ?").run(
      req.authUser!.name,
      id
    );
    broadcastEvent('waste:updated', { id });
    res.json({ ok: true });
    return;
  }

  if (kind === 'certification') {
    const row = db.prepare('SELECT photo_url FROM certifications WHERE id = ?').get(id) as
      | { photo_url?: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Certification not found.' });
      return;
    }
    tryDeleteUploadedFile(String(row.photo_url || ''));
    db.prepare("UPDATE certifications SET photo_url = '', photo_uploaded_at = '', verified_by = ? WHERE id = ?").run(
      req.authUser!.name,
      id
    );
    broadcastEvent('safety:updated', { id });
    res.json({ ok: true });
    return;
  }

  res.status(400).json({ error: 'Unsupported photo category.' });
});

app.patch('/api/staff/verify/dish-image/:id', requireAuth, requireSupervisor, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { verified } = req.body as { verified?: boolean };
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  db.prepare(
    "UPDATE dishes SET image_verified = ?, verified_by = ?, photo_uploaded_at = CASE WHEN photo_uploaded_at = '' AND image_url LIKE '/uploads/%' THEN ? ELSE photo_uploaded_at END WHERE id = ?"
  ).run(verified === false ? 0 : 1, req.authUser!.name, nowStr, id);
  broadcastEvent('menu:updated', { dishId: id });
  res.json({ ok: true });
});

app.patch('/api/staff/verify/ingredient/:id', requireAuth, requireSupervisor, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { status } = req.body as { status?: string };
  if (status !== 'VERIFIED' && status !== 'REJECTED') {
    res.status(400).json({ error: 'Status must be VERIFIED or REJECTED.' });
    return;
  }
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  db.prepare('UPDATE ingredients SET verification_status = ?, verified_by = ?, verified_at = ? WHERE id = ?').run(
    status,
    req.authUser!.name,
    nowStr,
    id
  );
  broadcastEvent('inventory:updated', { ingredientId: id });
  res.json({ ok: true });
});

app.patch('/api/staff/verify/wastage/:id', requireAuth, requireSupervisor, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { status } = req.body as { status?: string };
  if (status !== 'VERIFIED' && status !== 'REJECTED') {
    res.status(400).json({ error: 'Status must be VERIFIED or REJECTED.' });
    return;
  }
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  db.prepare('UPDATE food_wastage SET verification_status = ?, verified_by = ?, verified_at = ? WHERE id = ?').run(
    status,
    req.authUser!.name,
    nowStr,
    id
  );
  broadcastEvent('waste:updated', { id });
  res.json({ ok: true });
});

app.patch('/api/staff/verify/certification/:id', requireAuth, requireSupervisor, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { status, verification_source } = req.body as {
    status?: string;
    verification_source?: string;
  };
  if (status !== 'VERIFIED' && status !== 'REJECTED' && status !== 'OVERDUE') {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
  db.prepare(
    `UPDATE certifications SET
      verification_status = ?,
      verification_source = COALESCE(?, verification_source),
      verified_by = ?, verified_at = ?
     WHERE id = ?`
  ).run(status, verification_source || null, req.authUser!.name, nowStr, id);
  broadcastEvent('safety:updated', { id });
  res.json({ ok: true });
});

app.patch('/api/staff/verify/temperature/:id', requireAuth, requireSupervisor, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body as { status?: string };
  if (status !== 'VERIFIED' && status !== 'OVERDUE') {
    res.status(400).json({ error: 'Invalid temperature log status.' });
    return;
  }
  db.prepare('UPDATE temperature_logs SET status = ? WHERE id = ?').run(status, id);
  broadcastEvent('hygiene:updated', { tempId: id });
  res.json({ ok: true });
});

app.post('/api/staff/reviews/:id/reply', requireAuth, requirePermission('manage_feedback'), (req, res) => {
  const id = Number(req.params.id);
  const { reply } = req.body as { reply?: string };
  if (!reply || reply.trim().length < 2) {
    res.status(400).json({ error: 'Reply cannot be empty.' });
    return;
  }
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  db.prepare('UPDATE reviews SET staff_reply = ?, replied_at = ? WHERE id = ?').run(reply.trim(), nowStr, id);
  broadcastEvent('feedback:updated', { reviewId: id });
  res.json({ ok: true });
});

app.patch('/api/staff/complaints/:id', requireAuth, requirePermission('manage_feedback'), (req, res) => {
  const id = Number(req.params.id);
  const { status, resolution_notes } = req.body as { status?: string; resolution_notes?: string };
  const valid = ['OPEN', 'INVESTIGATING', 'RESOLVED'];
  if (!status || !valid.includes(status)) {
    res.status(400).json({ error: 'Invalid complaint status.' });
    return;
  }
  const resolvedAt = status === 'RESOLVED' ? new Date().toISOString().replace('T', ' ').slice(0, 19) : '';
  db.prepare('UPDATE complaints SET status = ?, resolution_notes = ?, resolved_at = ? WHERE id = ?').run(
    status,
    String(resolution_notes || ''),
    resolvedAt,
    id
  );
  broadcastEvent('feedback:updated', { complaintId: id });
  res.json({ ok: true });
});

// ==================== STAFF REPORTS & ANALYTICS ====================

app.get('/api/staff/reports', requireAuth, requirePermission('view_reports'), (_req, res) => {
  const orders = db.prepare('SELECT * FROM orders').all() as Array<Record<string, unknown>>;
  const completedOrActive = orders.filter((o) => o.status !== 'REJECTED');
  const totalRevenue = completedOrActive.reduce((s, o) => s + Number(o.total_amount), 0);
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const todayRevenue = completedOrActive
    .filter((o) => String(o.created_at).startsWith(todayPrefix))
    .reduce((s, o) => s + Number(o.total_amount), 0);

  const dailySalesMap = new Map<string, number>();
  for (const o of completedOrActive) {
    const day = String(o.created_at).slice(0, 10);
    dailySalesMap.set(day, (dailySalesMap.get(day) ?? 0) + Number(o.total_amount));
  }

  const statusCounts: Record<string, number> = {};
  for (const o of orders) {
    const st = String(o.status);
    statusCounts[st] = (statusCounts[st] ?? 0) + 1;
  }

  const topDishes = db
    .prepare(
      `SELECT dish_name_en, dish_name_hi, SUM(quantity) as total_qty, SUM(line_total) as total_sales
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status != 'REJECTED'
       GROUP BY dish_id
       ORDER BY total_qty DESC
       LIMIT 6`
    )
    .all();

  const transparency = buildTransparencyPayload();

  res.json({
    total_orders: orders.length,
    total_revenue: Math.round(totalRevenue * 100) / 100,
    today_revenue: Math.round(todayRevenue * 100) / 100,
    daily_sales: Array.from(dailySalesMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, revenue]) => ({ date, revenue: Math.round(revenue * 100) / 100 })),
    status_counts: statusCounts,
    top_dishes: topDishes,
    transparency_metrics: transparency.metrics,
  });
});

// ==================== SERVER & VITE MOUNT ====================

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const httpServer = http.createServer(app);
  initWebSocketServer(httpServer);

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist/index.html'));
  if (isProd) {
    app.use(express.static(path.resolve('dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`TrustBite server running on http://0.0.0.0:${port}`);
  });
}

startServer();
