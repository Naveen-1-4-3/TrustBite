import path from 'path';
import fs from 'fs';
import { DatabaseSync } from 'node:sqlite';

// Use a mounted persistent directory in production; fall back to the project root locally.
const dataDir = path.resolve(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || process.cwd());
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'trustbite.db');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'STAFF', 'SUPERVISOR', 'OWNER')),
      permissions_json TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS menu_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name_en TEXT NOT NULL,
      name_hi TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      fssai_reg TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS ingredients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name_en TEXT NOT NULL,
      name_hi TEXT NOT NULL,
      unit TEXT NOT NULL,
      stock_qty REAL NOT NULL DEFAULT 0,
      min_threshold REAL NOT NULL DEFAULT 5,
      purchase_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      storage_condition_en TEXT NOT NULL,
      storage_condition_hi TEXT NOT NULL,
      supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      is_frozen INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS dishes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
      name_en TEXT NOT NULL,
      name_hi TEXT NOT NULL,
      description_en TEXT NOT NULL,
      description_hi TEXT NOT NULL,
      base_price REAL NOT NULL,
      gst_percent REAL NOT NULL DEFAULT 5,
      packaging_charge REAL NOT NULL DEFAULT 12,
      image_url TEXT NOT NULL DEFAULT '',
      available INTEGER NOT NULL DEFAULT 1,
      is_veg INTEGER NOT NULL DEFAULT 1,
      is_vegan INTEGER NOT NULL DEFAULT 0,
      serving_weight_g INTEGER NOT NULL DEFAULT 250,
      pieces_per_serving TEXT NOT NULL DEFAULT '1 bowl',
      standardized_serving_label TEXT NOT NULL DEFAULT '1 full portion (250g)',
      cooking_method TEXT NOT NULL CHECK (cooking_method IN ('Fried', 'Steamed', 'Grilled', 'Roasted', 'Boiled', 'Raw/Chilled')),
      prep_style TEXT NOT NULL DEFAULT 'Freshly Prepared · Cooked to Order',
      cooking_oil_en TEXT NOT NULL DEFAULT 'Cold-Pressed Groundnut Oil',
      cooking_oil_hi TEXT NOT NULL DEFAULT 'कोल्ड-प्रेस्ड मूंगफली तेल',
      uses_frozen INTEGER NOT NULL DEFAULT 0,
      added_sugar INTEGER NOT NULL DEFAULT 0,
      artificial_color INTEGER NOT NULL DEFAULT 0,
      oil_reuse_policy_en TEXT NOT NULL DEFAULT 'Single-batch daily oil; discarded after max 2 frying cycles & never topped up.',
      oil_reuse_policy_hi TEXT NOT NULL DEFAULT 'दैनिक सिंगल-बैच तेल; अधिकतम 2 तलने के चक्र के बाद बदला जाता है।',
      diet_tags_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS dish_ingredients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dish_id INTEGER NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
      ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
      quantity_label_en TEXT NOT NULL,
      quantity_label_hi TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dish_nutrition (
      dish_id INTEGER PRIMARY KEY REFERENCES dishes(id) ON DELETE CASCADE,
      calories REAL NOT NULL,
      protein_g REAL NOT NULL,
      carbs_g REAL NOT NULL,
      total_fat_g REAL NOT NULL,
      saturated_fat_g REAL NOT NULL,
      sugar_g REAL NOT NULL,
      sodium_mg REAL NOT NULL,
      fiber_g REAL NOT NULL,
      allergens_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL UNIQUE,
      customer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      order_type TEXT NOT NULL CHECK (order_type IN ('DINE_IN', 'TAKEAWAY', 'DELIVERY')),
      table_or_address TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PLACED', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED', 'REJECTED')),
      subtotal REAL NOT NULL,
      gst_amount REAL NOT NULL,
      packaging_fee REAL NOT NULL,
      total_amount REAL NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'UPI / Cash at Counter',
      payment_status TEXT NOT NULL DEFAULT 'PAID',
      notes TEXT NOT NULL DEFAULT '',
      rejection_reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      dish_id INTEGER NOT NULL REFERENCES dishes(id) ON DELETE RESTRICT,
      dish_name_en TEXT NOT NULL,
      dish_name_hi TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price REAL NOT NULL,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hygiene_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      area_key TEXT NOT NULL,
      area_name_en TEXT NOT NULL,
      area_name_hi TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      captured_at TEXT NOT NULL,
      gps_coords TEXT NOT NULL,
      cleaning_status TEXT NOT NULL,
      temp_celsius REAL,
      verification_source TEXT NOT NULL CHECK (verification_source IN ('RESTAURANT_RECORDED', 'INDEPENDENTLY_VERIFIED')),
      verification_status TEXT NOT NULL CHECK (verification_status IN ('VERIFIED', 'PENDING', 'REJECTED', 'OVERDUE')),
      inspector_notes_en TEXT NOT NULL DEFAULT '',
      inspector_notes_hi TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS cleaning_checklists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_en TEXT NOT NULL,
      task_hi TEXT NOT NULL,
      area_name_en TEXT NOT NULL,
      frequency TEXT NOT NULL,
      last_completed_at TEXT NOT NULL,
      completed_by TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('VERIFIED', 'PENDING', 'OVERDUE'))
    );

    CREATE TABLE IF NOT EXISTS temperature_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      unit_name_en TEXT NOT NULL,
      unit_name_hi TEXT NOT NULL,
      recorded_temp_c REAL NOT NULL,
      target_range TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('VERIFIED', 'PENDING', 'OVERDUE'))
    );

    CREATE TABLE IF NOT EXISTS certifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_en TEXT NOT NULL,
      title_hi TEXT NOT NULL,
      doc_type TEXT NOT NULL,
      registration_number TEXT NOT NULL,
      issued_by TEXT NOT NULL,
      valid_from TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      verification_source TEXT NOT NULL CHECK (verification_source IN ('RESTAURANT_UPLOADED', 'INDEPENDENTLY_VERIFIED')),
      verification_status TEXT NOT NULL CHECK (verification_status IN ('VERIFIED', 'PENDING', 'REJECTED', 'OVERDUE')),
      summary_en TEXT NOT NULL,
      summary_hi TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS food_wastage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      item_name_en TEXT NOT NULL,
      item_name_hi TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('INGREDIENT_EXPIRED', 'PREPARED_LEFTOVER', 'PREP_TRIM')),
      quantity_kg REAL NOT NULL,
      reason_en TEXT NOT NULL,
      reason_hi TEXT NOT NULL,
      disposal_method_en TEXT NOT NULL,
      disposal_method_hi TEXT NOT NULL,
      recorded_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      customer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_display_name TEXT NOT NULL,
      dish_id INTEGER REFERENCES dishes(id) ON DELETE SET NULL,
      taste_rating INTEGER NOT NULL CHECK (taste_rating BETWEEN 1 AND 5),
      quality_rating INTEGER NOT NULL CHECK (quality_rating BETWEEN 1 AND 5),
      hygiene_rating INTEGER NOT NULL CHECK (hygiene_rating BETWEEN 1 AND 5),
      service_rating INTEGER NOT NULL CHECK (service_rating BETWEEN 1 AND 5),
      value_rating INTEGER NOT NULL CHECK (value_rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      verified_order INTEGER NOT NULL DEFAULT 1,
      staff_reply TEXT NOT NULL DEFAULT '',
      replied_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      customer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_display_name TEXT NOT NULL,
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('OPEN', 'INVESTIGATING', 'RESOLVED')),
      resolution_notes TEXT NOT NULL DEFAULT '',
      resolved_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  migrateSchema();
  seedInitialData();
}

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrateSchema(): void {
  const usersSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql?: string } | undefined;

  if (usersSqlRow?.sql && !usersSqlRow.sql.includes("'SUPERVISOR'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN;');
    try {
      db.exec(`
        CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          phone TEXT NOT NULL DEFAULT '',
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'STAFF', 'SUPERVISOR', 'OWNER')),
          permissions_json TEXT NOT NULL DEFAULT '[]',
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO users_new (id, name, email, phone, password_hash, role, permissions_json, active, created_at)
        SELECT id, name, email, phone, password_hash, role, permissions_json, active, created_at FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  ensureColumn('users', 'staff_code', "TEXT NOT NULL DEFAULT ''");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_staff_code ON users(staff_code) WHERE staff_code != ''");

  // Backfill Supervisor / Owner IDs if missing
  const usersWithoutCode = db
    .prepare("SELECT id, role FROM users WHERE role IN ('OWNER', 'SUPERVISOR') AND (staff_code IS NULL OR staff_code = '')")
    .all() as Array<{ id: number; role: string }>;
  for (const u of usersWithoutCode) {
    const candidate = u.role === 'OWNER' ? 'SUP-001' : `SUP-${100 + u.id}`;
    const conflict = db.prepare('SELECT id FROM users WHERE UPPER(staff_code) = UPPER(?)').get(candidate);
    const finalCode = conflict ? `SUP-${100 + u.id}` : candidate;
    db.prepare('UPDATE users SET staff_code = ? WHERE id = ?').run(finalCode, u.id);
  }

  // Image & Supervisor verification metadata across non-order modules
  ensureColumn('ingredients', 'photo_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('ingredients', 'photo_uploaded_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('ingredients', 'verification_status', "TEXT NOT NULL DEFAULT 'VERIFIED'");
  ensureColumn('ingredients', 'submitted_by', "TEXT NOT NULL DEFAULT 'Kitchen Staff'");
  ensureColumn('ingredients', 'verified_by', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('ingredients', 'verified_at', "TEXT NOT NULL DEFAULT ''");

  ensureColumn('food_wastage', 'photo_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('food_wastage', 'photo_uploaded_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('food_wastage', 'quantity', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('food_wastage', 'unit', "TEXT NOT NULL DEFAULT 'kg'");
  ensureColumn('food_wastage', 'verification_status', "TEXT NOT NULL DEFAULT 'VERIFIED'");
  ensureColumn('food_wastage', 'verified_by', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('food_wastage', 'verified_at', "TEXT NOT NULL DEFAULT ''");
  db.exec('UPDATE food_wastage SET quantity = quantity_kg WHERE quantity = 0 AND quantity_kg != 0');

  ensureColumn('hygiene_records', 'photo_uploaded_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('hygiene_records', 'submitted_by', "TEXT NOT NULL DEFAULT 'Kitchen Staff'");
  ensureColumn('hygiene_records', 'verified_by', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('hygiene_records', 'verified_at', "TEXT NOT NULL DEFAULT ''");
  db.exec(
    "UPDATE hygiene_records SET photo_uploaded_at = captured_at WHERE photo_url != '' AND (photo_uploaded_at IS NULL OR photo_uploaded_at = '')"
  );

  ensureColumn('certifications', 'photo_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('certifications', 'photo_uploaded_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('certifications', 'submitted_by', "TEXT NOT NULL DEFAULT 'Management'");
  ensureColumn('certifications', 'verified_by', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('certifications', 'verified_at', "TEXT NOT NULL DEFAULT ''");

  ensureColumn('dishes', 'image_verified', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('dishes', 'verified_by', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('dishes', 'photo_uploaded_at', "TEXT NOT NULL DEFAULT ''");

  // One-time backfill of dummy hygiene images across existing databases
  db.exec(`
    CREATE TABLE IF NOT EXISTS seed_flags (
      key TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  const dummyFlag = db
    .prepare("SELECT key FROM seed_flags WHERE key = 'hygiene_dummy_photos_v1'")
    .get();
  if (!dummyFlag) {
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const dummyZones: Array<{
      area_key: string;
      area_name_en: string;
      area_name_hi: string;
      photo_url: string;
      cleaning_status: string;
      temp_celsius: number | null;
      verification_source: 'RESTAURANT_RECORDED' | 'INDEPENDENTLY_VERIFIED';
      notes_en: string;
      notes_hi: string;
    }> = [
      {
        area_key: 'cooking',
        area_name_en: 'Cooking Area',
        area_name_hi: 'खाना पकाने का क्षेत्र',
        photo_url: '/src/assets/images/kitchen_hygiene_clean_1797585119831.jpg',
        cleaning_status: 'Sanitized & Exhaust Degreased',
        temp_celsius: null,
        verification_source: 'INDEPENDENTLY_VERIFIED',
        notes_en: 'Quarterly third-party FSSAI audit passed with clean steel surfaces and food-grade oil logs.',
        notes_hi: 'तीसरे पक्ष के FSSAI ऑडिट में सभी स्टील सतहें व तेल लॉग सत्यापित।',
      },
      {
        area_key: 'dishwashing',
        area_name_en: 'Dishwashing Area',
        area_name_hi: 'बर्तन धोने का क्षेत्र',
        photo_url: '/src/assets/images/hygiene_dishwashing_1797589659405.jpg',
        cleaning_status: 'Hot Water Rinse (68°C) Active',
        temp_celsius: null,
        verification_source: 'INDEPENDENTLY_VERIFIED',
        notes_en: '3-compartment stainless steel sink workflow (wash, rinse, hot sanitize) and air-dry racks verified.',
        notes_hi: 'तीन-सिंक प्रणाली (धोना, खंगालना, गर्म सैनिटाइज़) व स्टील रैक सत्यापित।',
      },
      {
        area_key: 'raw_storage',
        area_name_en: 'Raw-Material Storage',
        area_name_hi: 'कच्चा माल भंडारण',
        photo_url: '/src/assets/images/hygiene_raw_storage_1797589659795.jpg',
        cleaning_status: 'FIFO Labeled & Elevated Racks',
        temp_celsius: 19.5,
        verification_source: 'RESTAURANT_RECORDED',
        notes_en: 'All dry grains stored 15cm above floor on stainless pallets in airtight containers with date labels.',
        notes_hi: 'सभी अनाज फर्श से 15 सेमी ऊपर एयरटाइट डिब्बों में दिनांक लेबल सहित।',
      },
      {
        area_key: 'waste_disposal',
        area_name_en: 'Waste-Disposal Area',
        area_name_hi: 'कचरा निस्तारण क्षेत्र',
        photo_url: '/src/assets/images/hygiene_waste_disposal_1797589660360.jpg',
        cleaning_status: 'Covered Wet/Dry Pedal Bins Cleared',
        temp_celsius: null,
        verification_source: 'RESTAURANT_RECORDED',
        notes_en: 'Segregated green compost and blue dry recyclable foot-pedal bins sanitized on tiled wash bay.',
        notes_hi: 'गीले व सूखे कचरे के ढके हुए पैडल बिन व सैनिटाइज़्ड फर्श सत्यापित।',
      },
      {
        area_key: 'kitchen_linen',
        area_name_en: 'Kitchen Linen & Towels',
        area_name_hi: 'रसोई लिनेन व तौलिया भंडार',
        photo_url: '/src/assets/images/hygiene_kitchen_linen_1797589660107.jpg',
        cleaning_status: 'Laundered, Color-Coded & Sealed',
        temp_celsius: null,
        verification_source: 'RESTAURANT_RECORDED',
        notes_en: 'Freshly laundered aprons, color-coded microfiber cloths, and sealed disposable wipes stored on steel racks.',
        notes_hi: 'धुले हुए एप्रन, रंग-कोडित कपड़े और सील्ड तौलिये स्टील रैक पर सुरक्षित।',
      },
      {
        area_key: 'refrigerators',
        area_name_en: 'Refrigerators & Freezers',
        area_name_hi: 'रेफ्रिजरेटर व फ्रीज़र',
        photo_url: '/src/assets/images/hygiene_refrigerator_1797589660213.jpg',
        cleaning_status: 'Defrosted & Gasket Cleaned',
        temp_celsius: 3.2,
        verification_source: 'INDEPENDENTLY_VERIFIED',
        notes_en: 'Digital probe confirmed dairy chiller at 3.2°C with covered labeled stainless gastronorm pans.',
        notes_hi: 'डिजिटल जांच में चिलर 3.2°C व ढके हुए लेबल स्टील कंटेनर दर्ज।',
      },
      {
        area_key: 'milk_ice_veg_storage',
        area_name_en: 'Milk, Ice & Vegetables Storage',
        area_name_hi: 'दूध, बर्फ व सब्ज़ी कोल्ड स्टोरेज',
        photo_url: '/src/assets/images/hygiene_milk_ice_veg_1797589660979.jpg',
        cleaning_status: 'Segregated Cold-Chain Zones Verified',
        temp_celsius: 2.8,
        verification_source: 'INDEPENDENTLY_VERIFIED',
        notes_en: 'Milk stored in sealed SS cans with date tags, ice kept in covered food-grade bin with dedicated scoop, and fresh vegetables in perforated breathable crates.',
        notes_hi: 'दूध सील्ड स्टील केन में, बर्फ ढके फूड-ग्रेड बिन में स्कूप सहित, और ताज़ी सब्ज़ियाँ हवादार क्रेट में संग्रहीत।',
      },
      {
        area_key: 'dining',
        area_name_en: 'Dining Area',
        area_name_hi: 'भोजन कक्ष',
        photo_url: '/src/assets/images/hero_indian_thali_1797585117212.jpg',
        cleaning_status: 'Tables & Floor Sanitized',
        temp_celsius: 24.0,
        verification_source: 'INDEPENDENTLY_VERIFIED',
        notes_en: 'Clean ventilated seating, handwash basin stocked with liquid soap and clean towels.',
        notes_hi: 'हवादार बैठने की व्यवस्था, हैंडवॉश बेसिन में साबुन व तौलिया उपलब्ध।',
      },
    ];

    const checkExisting = db.prepare('SELECT id FROM hygiene_records WHERE area_key = ? LIMIT 1');
    const updateExisting = db.prepare(`
      UPDATE hygiene_records SET
        photo_url = ?, photo_uploaded_at = ?, captured_at = ?,
        verification_status = 'VERIFIED', verified_by = 'Supervisor Audit', verified_at = ?
      WHERE area_key = ?
    `);
    const insertZone = db.prepare(`
      INSERT INTO hygiene_records (
        area_key, area_name_en, area_name_hi, photo_url, photo_uploaded_at, captured_at, gps_coords,
        cleaning_status, temp_celsius, verification_source, verification_status,
        inspector_notes_en, inspector_notes_hi, submitted_by, verified_by, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, '26.9124° N, 75.7873° E', ?, ?, ?, 'VERIFIED', ?, ?, 'Kitchen Staff', 'Supervisor Audit', ?)
    `);

    for (const z of dummyZones) {
      const exists = checkExisting.get(z.area_key);
      if (exists) {
        updateExisting.run(z.photo_url, nowStr, nowStr, nowStr, z.area_key);
      } else {
        insertZone.run(
          z.area_key,
          z.area_name_en,
          z.area_name_hi,
          z.photo_url,
          nowStr,
          nowStr,
          z.cleaning_status,
          z.temp_celsius,
          z.verification_source,
          z.notes_en,
          z.notes_hi,
          nowStr
        );
      }
    }
    db.prepare("INSERT OR IGNORE INTO seed_flags (key) VALUES ('hygiene_dummy_photos_v1')").run();
  }
}

export function isImageExpiredOneDay(timestampStr: string | null | undefined): boolean {
  const clean = String(timestampStr || '').trim();
  if (!clean) return true;
  const todayUtc = new Date().toISOString().slice(0, 10);
  const datePart = clean.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart) && datePart < todayUtc) {
    return true;
  }
  const isoCandidate = clean.includes('T')
    ? clean
    : `${clean.replace(' ', 'T')}${clean.length <= 16 ? ':00Z' : 'Z'}`;
  const parsedMs = Date.parse(isoCandidate);
  if (Number.isNaN(parsedMs)) return true;
  return Date.now() - parsedMs >= 24 * 60 * 60 * 1000;
}

export function computeFreshness(expiryDateStr: string): {
  status: 'Fresh' | 'Nearing Expiry' | 'Expired';
  daysRemaining: number;
} {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(expiryDateStr);
  exp.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { status: 'Expired', daysRemaining: diffDays };
  if (diffDays <= 3) return { status: 'Nearing Expiry', daysRemaining: diffDays };
  return { status: 'Fresh', daysRemaining: diffDays };
}

function isoDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function seedInitialData(): void {
  const catCountRow = db.prepare('SELECT COUNT(*) as c FROM menu_categories').get() as { c: number };
  if (catCountRow.c > 0) return;

  // 1. Categories
  const insertCat = db.prepare(
    'INSERT INTO menu_categories (slug, name_en, name_hi, sort_order) VALUES (?, ?, ?, ?)'
  );
  const catNorth = Number(insertCat.run('north-indian', 'North Indian', 'उत्तर भारतीय', 1).lastInsertRowid);
  const catSouth = Number(insertCat.run('south-indian', 'South Indian', 'दक्षिण भारतीय', 2).lastInsertRowid);
  const catSnacks = Number(insertCat.run('snacks', 'Snacks', 'नाश्ता', 3).lastInsertRowid);
  const catMeals = Number(insertCat.run('meals', 'Meals & Thalis', 'भोजन और थाली', 4).lastInsertRowid);
  const catBev = Number(insertCat.run('beverages', 'Beverages', 'पेय पदार्थ', 5).lastInsertRowid);

  // 2. Suppliers
  const insertSup = db.prepare(
    'INSERT INTO suppliers (name, contact_phone, fssai_reg, location, verified) VALUES (?, ?, ?, ?, ?)'
  );
  const supDairy = Number(
    insertSup.run('Jaipur Dairy & Paneer Co-op', '+91-98290-11420', '12224026001104', 'Sodala, Jaipur', 1).lastInsertRowid
  );
  const supMandi = Number(
    insertSup.run('Muhana Fresh Produce Mandi', '+91-94140-55812', '12224026000891', 'Muhana Mandi, Jaipur', 1).lastInsertRowid
  );
  const supGrain = Number(
    insertSup.run('Annapurna Grains & Pulses Mill', '+91-98281-33019', '12223026000412', 'VKI Area, Jaipur', 1).lastInsertRowid
  );
  const supOil = Number(
    insertSup.run('Kachi Ghani Oil & Spice House', '+91-97845-22190', '12224026001550', 'Johari Bazaar, Jaipur', 1).lastInsertRowid
  );
  const supBakery = Number(
    insertSup.run('Sitapura Fresh Bakery & Cold Chain', '+91-99280-77410', '12224026001920', 'Sitapura, Jaipur', 1).lastInsertRowid
  );

  // 3. Ingredients (relative to today so Fresh / Nearing Expiry / Expired demo rows are always accurate)
  const insertIng = db.prepare(`
    INSERT INTO ingredients (
      name_en, name_hi, unit, stock_qty, min_threshold, purchase_date, expiry_date,
      storage_condition_en, storage_condition_hi, supplier_id, is_frozen
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const ingPaneer = Number(insertIng.run('Fresh Malai Paneer', 'ताज़ा मलाई पनीर', 'kg', 14.5, 5, isoDateOffset(-1), isoDateOffset(2), 'Chilled Stainless Tray (3°C)', 'ठंडा स्टील ट्रे (3°C)', supDairy, 0).lastInsertRowid);
  const ingToorDal = Number(insertIng.run('Unpolished Toor Dal', 'बिना पॉलिश तूर दाल', 'kg', 42, 10, isoDateOffset(-25), isoDateOffset(150), 'Dry Ventilated Steel Rack', 'सूखा हवादार स्टील रैक', supGrain, 0).lastInsertRowid);
  const ingTomato = Number(insertIng.run('Desi Tomatoes', 'देसी टमाटर', 'kg', 28, 8, isoDateOffset(-2), isoDateOffset(5), 'Cool Ventilated Crate (12°C)', 'ठंडा हवादार क्रेट (12°C)', supMandi, 0).lastInsertRowid);
  const ingCurd = Number(insertIng.run('Fresh Buffalo Milk & Curd', 'ताज़ा दूध व दही', 'litre', 22, 8, isoDateOffset(-1), isoDateOffset(1), 'Dedicated Dairy Chiller (3°C)', 'डेयरी चिलर (3°C)', supDairy, 0).lastInsertRowid);
  const ingRice = Number(insertIng.run('Aged Basmati Rice', 'बासमती चावल', 'kg', 65, 15, isoDateOffset(-40), isoDateOffset(280), 'Airtight Food-Grade Bin', 'एयरटाइट फूड-ग्रेड बिन', supGrain, 0).lastInsertRowid);
  const ingGroundnutOil = Number(insertIng.run('Cold-Pressed Groundnut Oil', 'कोल्ड-प्रेस्ड मूंगफली तेल', 'litre', 38, 10, isoDateOffset(-15), isoDateOffset(180), 'Cool Dark Stainless Drum', 'ठंडा गहरा स्टील ड्रम', supOil, 0).lastInsertRowid);
  const ingChana = Number(insertIng.run('Kabuli Chana (Chickpeas)', 'काबुली चना', 'kg', 30, 8, isoDateOffset(-20), isoDateOffset(160), 'Dry Pantry Bin', 'सूखा पेंट्री बिन', supGrain, 0).lastInsertRowid);
  const ingRajma = Number(insertIng.run('Jammu Rajma Chitra', 'राजमा चित्रा', 'kg', 24, 6, isoDateOffset(-22), isoDateOffset(165), 'Dry Pantry Bin', 'सूखा पेंट्री बिन', supGrain, 0).lastInsertRowid);
  const ingBatter = Number(insertIng.run('Fermented Rice-Urad Batter', 'इडली-डोसा बैटर', 'litre', 18, 6, isoDateOffset(-1), isoDateOffset(2), 'Refrigerated Steel Vat (4°C)', 'रेफ्रिजरेटेड स्टील बर्तन (4°C)', supMandi, 0).lastInsertRowid);
  const ingPotatoOnion = Number(insertIng.run('Fresh Potatoes & Red Onions', 'ताज़ा आलू व प्याज', 'kg', 55, 15, isoDateOffset(-3), isoDateOffset(12), 'Dry Wire Mesh Basket', 'सूखी जालीदार टोकरी', supMandi, 0).lastInsertRowid);
  const ingAtta = Number(insertIng.run('Whole Wheat Chakki Atta', 'साबुत गेहूँ चक्की आटा', 'kg', 60, 15, isoDateOffset(-10), isoDateOffset(85), 'Sealed Dry Storage', 'सील्ड सूखा भंडार', supGrain, 0).lastInsertRowid);
  const ingButter = Number(insertIng.run('Pasteurized Table Butter', 'पाश्चराइज्ड मक्खन', 'kg', 9, 3, isoDateOffset(-8), isoDateOffset(45), 'Chiller Shelf (2°C)', 'चिलर शेल्फ (2°C)', supDairy, 0).lastInsertRowid);
  const ingPav = Number(insertIng.run('Whole-Flour Pav Buns', 'ताज़ा पाव बन', 'packs', 12, 5, isoDateOffset(-1), isoDateOffset(1), 'Clean Dry Bread Cabinet', 'साफ़ सूखी ब्रेड कैबिनेट', supBakery, 0).lastInsertRowid);
  const ingHerbs = Number(insertIng.run('Fresh Mint & Coriander', 'ताज़ा पुदीना व धनिया', 'kg', 5.5, 2, isoDateOffset(-1), isoDateOffset(4), 'Vegetable Crisper (4°C)', 'सब्ज़ी क्रिस्पर (4°C)', supMandi, 0).lastInsertRowid);
  const ingTeaSpices = Number(insertIng.run('Assam CTC Tea & Whole Spices', 'असम चाय व साबुत मसाले', 'kg', 16, 4, isoDateOffset(-18), isoDateOffset(220), 'Airtight Steel Masala Box', 'एयरटाइट स्टील मसाला बॉक्स', supOil, 0).lastInsertRowid);
  const ingLemon = Number(insertIng.run('Fresh Kagzi Lemons', 'ताज़ा कागज़ी नींबू', 'kg', 8, 2.5, isoDateOffset(-2), isoDateOffset(7), 'Cool Perforated Basket', 'ठंडी हवादार टोकरी', supMandi, 0).lastInsertRowid);
  const ingCashew = Number(insertIng.run('Whole Cashews & Raisins', 'काजू व किशमिश', 'kg', 6.5, 2, isoDateOffset(-12), isoDateOffset(120), 'Vacuum Glass Jar', 'वैक्यूम कांच जार', supOil, 0).lastInsertRowid);
  const ingBesan = Number(insertIng.run('Chana Besan (Gram Flour)', 'चने का बेसन', 'kg', 25, 6, isoDateOffset(-14), isoDateOffset(110), 'Airtight Dry Bin', 'एयरटाइट सूखा बिन', supGrain, 0).lastInsertRowid);
  // Quarantined expired ingredient batch for full transparency demonstration
  insertIng.run('Quarantined Tamarind Pulp Batch #T-11', 'क्वारंटीन इमली पल्प बैच #T-11', 'kg', 1.2, 1, isoDateOffset(-14), isoDateOffset(-2), 'Quarantine Waste Bin (Not Served)', 'क्वारंटीन कचरा बिन (उपयोग में नहीं)', supMandi, 0);

  // 4. Dishes + Nutrition + Ingredient Links
  const insertDish = db.prepare(`
    INSERT INTO dishes (
      category_id, name_en, name_hi, description_en, description_hi,
      base_price, gst_percent, packaging_charge, image_url, available, is_veg, is_vegan,
      serving_weight_g, pieces_per_serving, standardized_serving_label,
      cooking_method, prep_style, cooking_oil_en, cooking_oil_hi,
      uses_frozen, added_sugar, artificial_color, oil_reuse_policy_en, oil_reuse_policy_hi, diet_tags_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertNut = db.prepare(`
    INSERT INTO dish_nutrition (
      dish_id, calories, protein_g, carbs_g, total_fat_g, saturated_fat_g, sugar_g, sodium_mg, fiber_g, allergens_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertLink = db.prepare(`
    INSERT INTO dish_ingredients (dish_id, ingredient_id, quantity_label_en, quantity_label_hi) VALUES (?, ?, ?, ?)
  `);

  type SeedDish = {
    cat: number;
    name_en: string;
    name_hi: string;
    desc_en: string;
    desc_hi: string;
    price: number;
    pkg: number;
    img: string;
    veg: number;
    vegan: number;
    weight: number;
    pieces: string;
    servingLabel: string;
    method: 'Fried' | 'Steamed' | 'Grilled' | 'Roasted' | 'Boiled' | 'Raw/Chilled';
    prep: string;
    oil_en: string;
    oil_hi: string;
    addedSugar: number;
    dietTags: string[];
    nut: [number, number, number, number, number, number, number, number, string[]];
    links: [number, string, string][];
  };

  const IMG_THALI = '/src/assets/images/hero_indian_thali_1797585117212.jpg';
  const IMG_PANEER = '/src/assets/images/dish_paneer_masala_1797585117362.jpg';
  const IMG_DOSA = '/src/assets/images/dish_masala_dosa_1797585117521.jpg';
  const IMG_SNACKS = '/src/assets/images/dish_samosa_pavbhaji_1797585118003.jpg';
  const IMG_BIRYANI = '/src/assets/images/dish_biryani_lassi_1797585118506.jpg';

  const seedDishes: SeedDish[] = [
    // North Indian
    {
      cat: catNorth,
      name_en: 'Dal Tadka',
      name_hi: 'दाल तड़का',
      desc_en: 'Slow-simmered yellow toor dal tempered with cumin, garlic, tomatoes, and fresh coriander.',
      desc_hi: 'जीरा, लहसुन, टमाटर और ताज़े धनिये के तड़के वाली धीमी आंच पर पकी तूर दाल।',
      price: 140,
      pkg: 12,
      img: IMG_PANEER,
      veg: 1,
      vegan: 1,
      weight: 300,
      pieces: '1 bowl (300g)',
      servingLabel: '1 standard steel katori bowl (300g)',
      method: 'Boiled',
      prep: 'Freshly Prepared · Cooked to Order',
      oil_en: 'Cold-Pressed Groundnut Oil (10ml)',
      oil_hi: 'कोल्ड-प्रेस्ड मूंगफली तेल (10ml)',
      addedSugar: 0,
      dietTags: ['Weight Loss', 'High Protein', 'Low Sugar', 'Low Fat', 'Diabetic-Friendly Options', 'Balanced Diet'],
      nut: [260, 14.5, 36, 6.2, 1.1, 2.8, 490, 9.4, []],
      links: [
        [ingToorDal, '90g dry dal', '90g सूखी दाल'],
        [ingTomato, '60g chopped', '60g कटे टमाटर'],
        [ingGroundnutOil, '10ml tempering', '10ml तड़का तेल'],
        [ingHerbs, '10g coriander', '10g ताज़ा धनिया'],
      ],
    },
    {
      cat: catNorth,
      name_en: 'Paneer Butter Masala',
      name_hi: 'पनीर बटर मसाला',
      desc_en: 'Soft fresh malai paneer cubes simmered in rich tomato-cashew gravy with pasteurized butter.',
      desc_hi: 'ताज़े मलाई पनीर के टुकड़े टमाटर-काजू की ग्रेवी और मक्खन के साथ।',
      price: 220,
      pkg: 15,
      img: IMG_PANEER,
      veg: 1,
      vegan: 0,
      weight: 320,
      pieces: '8–10 paneer cubes (320g)',
      servingLabel: '1 full serving bowl (320g)',
      method: 'Boiled',
      prep: 'Freshly Prepared · Gravy Base Daily',
      oil_en: 'Pasteurized Butter & Groundnut Oil',
      oil_hi: 'पाश्चराइज्ड मक्खन व मूंगफली तेल',
      addedSugar: 1,
      dietTags: ['Weight Gain', 'High Protein'],
      nut: [485, 19.8, 22, 34.5, 16.2, 6.5, 760, 3.8, ['Dairy', 'Tree Nuts (Cashew)']],
      links: [
        [ingPaneer, '140g fresh cubes', '140g ताज़ा पनीर'],
        [ingTomato, '120g puree', '120g टमाटर प्यूरी'],
        [ingButter, '18g butter', '18g मक्खन'],
        [ingCashew, '15g paste', '15g काजू पेस्ट'],
      ],
    },
    {
      cat: catNorth,
      name_en: 'Shahi Paneer',
      name_hi: 'शाही पनीर',
      desc_en: 'Traditional mildly spiced paneer curry enriched with curd, cashews, and cardamom.',
      desc_hi: 'दही, काजू और इलायची से बनी हल्की मसालेदार पारंपरिक शाही पनीर।',
      price: 235,
      pkg: 15,
      img: IMG_PANEER,
      veg: 1,
      vegan: 0,
      weight: 320,
      pieces: '8–10 paneer cubes (320g)',
      servingLabel: '1 full serving bowl (320g)',
      method: 'Boiled',
      prep: 'Freshly Prepared · Cooked to Order',
      oil_en: 'Pasteurized Butter & Groundnut Oil',
      oil_hi: 'पाश्चराइज्ड मक्खन व मूंगफली तेल',
      addedSugar: 1,
      dietTags: ['Weight Gain', 'High Protein'],
      nut: [510, 18.6, 24, 36.8, 17.4, 8.2, 710, 3.1, ['Dairy', 'Tree Nuts (Cashew)']],
      links: [
        [ingPaneer, '140g fresh cubes', '140g ताज़ा पनीर'],
        [ingCurd, '60ml fresh curd', '60ml ताज़ा दही'],
        [ingCashew, '20g cashew paste', '20g काजू पेस्ट'],
        [ingButter, '15g butter', '15g मक्खन'],
      ],
    },
    {
      cat: catNorth,
      name_en: 'Chole Bhature',
      name_hi: 'छोले भटूरे',
      desc_en: 'Slow-cooked Amritsari kabuli chana served with two freshly puffed wheat-flour bhature and pickled onion.',
      desc_hi: 'अमृतसरी काबुली छोले दो ताज़े फूले भटूरे और प्याज के साथ।',
      price: 160,
      pkg: 15,
      img: IMG_PANEER,
      veg: 1,
      vegan: 1,
      weight: 410,
      pieces: '2 bhature + 1 bowl chole',
      servingLabel: '2 bhature + 220g chole',
      method: 'Fried',
      prep: 'Chole Prepared Daily · Bhature Fried to Order',
      oil_en: 'Cold-Pressed Groundnut Oil',
      oil_hi: 'कोल्ड-प्रेस्ड मूंगफली तेल',
      addedSugar: 0,
      dietTags: ['Weight Gain', 'High Protein'],
      nut: [620, 18.2, 78, 25.4, 4.8, 4.1, 890, 11.2, ['Gluten (Wheat)']],
      links: [
        [ingChana, '110g boiled chana', '110g उबले छोले'],
        [ingAtta, '120g dough', '120g आटा-मैदा'],
        [ingTomato, '60g masala', '60g टमाटर मसाला'],
        [ingGroundnutOil, '22ml frying absorption', '22ml तलने का तेल'],
      ],
    },
    {
      cat: catNorth,
      name_en: 'Rajma Chawal',
      name_hi: 'राजमा चावल',
      desc_en: 'Home-style Jammu red kidney beans simmered in onion-tomato gravy served over steamed basmati rice.',
      desc_hi: 'घर जैसा जम्मू राजमा प्याज-टमाटर की ग्रेवी में, उबले बासमती चावल के साथ।',
      price: 150,
      pkg: 12,
      img: IMG_THALI,
      veg: 1,
      vegan: 1,
      weight: 380,
      pieces: '1 plate (rice + rajma)',
      servingLabel: '200g rice + 180g rajma',
      method: 'Boiled',
      prep: 'Rajma Simmered Morning Batch · Steamed Rice',
      oil_en: 'Cold-Pressed Groundnut Oil (8ml)',
      oil_hi: 'कोल्ड-प्रेस्ड मूंगफली तेल (8ml)',
      addedSugar: 0,
      dietTags: ['High Protein', 'Low Sugar', 'Low Fat', 'Balanced Diet'],
      nut: [410, 16.4, 68, 6.8, 1.2, 3.2, 540, 11.8, []],
      links: [
        [ingRajma, '85g soaked rajma', '85g भीगा राजमा'],
        [ingRice, '180g cooked rice', '180g पका चावल'],
        [ingTomato, '65g puree', '65g टमाटर'],
        [ingPotatoOnion, '40g red onion', '40g प्याज'],
      ],
    },

    // South Indian
    {
      cat: catSouth,
      name_en: 'Idli Sambar',
      name_hi: 'इडली सांभर',
      desc_en: 'Three soft steamed fermented rice-lentil idlis served with hot vegetable sambar and fresh coconut chutney.',
      desc_hi: 'तीन नरम भाप से पकी इडली, गरमागरम सब्ज़ी सांभर और ताज़ी नारियल चटनी के साथ।',
      price: 90,
      pkg: 10,
      img: IMG_DOSA,
      veg: 1,
      vegan: 1,
      weight: 310,
      pieces: '3 idlis + sambar + chutney',
      servingLabel: '3 idlis (180g) + 130g sambar',
      method: 'Steamed',
      prep: 'Steamed Fresh to Order',
      oil_en: 'Minimal Tempering Oil (3ml)',
      oil_hi: 'न्यूनतम तड़का तेल (3ml)',
      addedSugar: 0,
      dietTags: ['Weight Loss', 'Low Sugar', 'Low Fat', 'Low Sodium', 'Diabetic-Friendly Options', 'Balanced Diet'],
      nut: [245, 9.2, 44, 3.1, 0.8, 2.1, 360, 5.6, []],
      links: [
        [ingBatter, '190ml fermented batter', '190ml इडली बैटर'],
        [ingToorDal, '40g sambar dal', '40g सांभर दाल'],
        [ingTomato, '35g sambar base', '35g टमाटर'],
      ],
    },
    {
      cat: catSouth,
      name_en: 'Masala Dosa',
      name_hi: 'मसाला डोसा',
      desc_en: 'Crisp fermented rice-urad crepe filled with lightly spiced potato-onion masala, sambar and two chutneys.',
      desc_hi: 'कुरकुरा मसाला डोसा हल्के मसालेदार आलू-प्याज की भरावन, सांभर और दो चटनी के साथ।',
      price: 130,
      pkg: 12,
      img: IMG_DOSA,
      veg: 1,
      vegan: 1,
      weight: 340,
      pieces: '1 full dosa + sambar + 2 chutneys',
      servingLabel: '1 dosa (210g) + 130g accompaniments',
      method: 'Roasted',
      prep: 'Freshly Roasted on Cast-Iron Tawa to Order',
      oil_en: 'Cold-Pressed Groundnut Oil (8ml)',
      oil_hi: 'कोल्ड-प्रेस्ड मूंगफली तेल (8ml)',
      addedSugar: 0,
      dietTags: ['Low Sugar', 'Balanced Diet'],
      nut: [365, 9.8, 58, 10.4, 2.1, 3.0, 520, 6.2, []],
      links: [
        [ingBatter, '160ml dosa batter', '160ml डोसा बैटर'],
        [ingPotatoOnion, '110g potato-onion', '110g आलू-प्याज'],
        [ingToorDal, '35g sambar', '35g सांभर'],
      ],
    },
    {
      cat: catSouth,
      name_en: 'Onion Uttapam',
      name_hi: 'प्याज उत्तपम',
      desc_en: 'Thick fermented pancake topped with finely diced onions, tomatoes, green chillies, and coriander.',
      desc_hi: 'बारीक कटे प्याज, टमाटर, हरी मिर्च और धनिये से सजा गाढ़ा उत्तपम।',
      price: 125,
      pkg: 12,
      img: IMG_DOSA,
      veg: 1,
      vegan: 1,
      weight: 290,
      pieces: '1 thick uttapam + sambar',
      servingLabel: '1 uttapam (200g) + 90g sambar',
      method: 'Roasted',
      prep: 'Freshly Prepared · Cooked to Order',
      oil_en: 'Cold-Pressed Groundnut Oil (7ml)',
      oil_hi: 'कोल्ड-प्रेस्ड मूंगफली तेल (7ml)',
      addedSugar: 0,
      dietTags: ['Weight Loss', 'Low Sugar', 'Low Fat', 'Diabetic-Friendly Options', 'Balanced Diet'],
      nut: [295, 9.5, 48, 6.9, 1.4, 3.4, 420, 5.4, []],
      links: [
        [ingBatter, '180ml batter', '180ml बैटर'],
        [ingPotatoOnion, '55g diced onion', '55g कटा प्याज'],
        [ingTomato, '35g diced tomato', '35g कटे टमाटर'],
      ],
    },
    {
      cat: catSouth,
      name_en: 'Medu Vada',
      name_hi: 'मेदु वड़ा',
      desc_en: 'Two crispy golden urad-dal lentil doughnuts with black pepper and curry leaves, served with sambar.',
      desc_hi: 'काली मिर्च और करी पत्ते वाले दो कुरकुरे उड़द दाल के मेदु वड़े, सांभर के साथ।',
      price: 95,
      pkg: 10,
      img: IMG_DOSA,
      veg: 1,
      vegan: 1,
      weight: 220,
      pieces: '2 vadas + 1 bowl sambar',
      servingLabel: '2 vadas (120g) + 100g sambar',
      method: 'Fried',
      prep: 'Fried Fresh in Morning & Evening Batches',
      oil_en: 'Cold-Pressed Groundnut Oil',
      oil_hi: 'कोल्ड-प्रेस्ड मूंगफली तेल',
      addedSugar: 0,
      dietTags: ['High Protein', 'Low Sugar'],
      nut: [315, 11.4, 34, 14.8, 2.4, 1.6, 440, 6.5, []],
      links: [
        [ingBatter, '130ml thick urad batter', '130ml उड़द बैटर'],
        [ingToorDal, '35g sambar', '35g सांभर'],
        [ingGroundnutOil, '14ml frying absorption', '14ml तलने का तेल'],
      ],
    },

    // Snacks
    {
      cat: catSnacks,
      name_en: 'Punjabi Samosa (2 pcs)',
      name_hi: 'पंजाबी समोसा (2 पीस)',
      desc_en: 'Crisp hand-folded pastry filled with roasted cumin potatoes and green peas, served with fresh mint chutney.',
      desc_hi: 'भुने जीरे, आलू और मटर की भरावन वाले दो कुरकुरे समोसे, ताज़ी पुदीना चटनी के साथ।',
      price: 45,
      pkg: 8,
      img: IMG_SNACKS,
      veg: 1,
      vegan: 1,
      weight: 180,
      pieces: '2 samosas + 30g chutney',
      servingLabel: '2 medium samosas (150g) + chutney',
      method: 'Fried',
      prep: 'Prepared Fresh Twice Daily',
      oil_en: 'Cold-Pressed Groundnut Oil',
      oil_hi: 'कोल्ड-प्रेस्ड मूंगफली तेल',
      addedSugar: 0,
      dietTags: ['Low Sugar'],
      nut: [380, 7.2, 46, 18.6, 3.8, 1.9, 560, 4.1, ['Gluten (Wheat)']],
      links: [
        [ingPotatoOnion, '90g spiced potato', '90g मसाला आलू'],
        [ingAtta, '60g pastry crust', '60g परत आटा'],
        [ingHerbs, '20g mint chutney', '20g पुदीना चटनी'],
        [ingGroundnutOil, '16ml frying absorption', '16ml तलने का तेल'],
      ],
    },
    {
      cat: catSnacks,
      name_en: 'Pyaaz Kachori (2 pcs)',
      name_hi: 'प्याज कचौरी (2 पीस)',
      desc_en: 'Jaipur-style flaky kachoris stuffed with caramelized spiced onions and coriander seeds.',
      desc_hi: 'भुने मसालेदार प्याज और साबुत धनिये की भरावन वाली जयपुर शैली की खस्ता कचौरी।',
      price: 60,
      pkg: 8,
      img: IMG_SNACKS,
      veg: 1,
      vegan: 1,
      weight: 190,
      pieces: '2 kachoris + chutney',
      servingLabel: '2 kachoris (160g) + 30g chutney',
      method: 'Fried',
      prep: 'Prepared Fresh Twice Daily',
      oil_en: 'Cold-Pressed Groundnut Oil',
      oil_hi: 'कोल्ड-प्रेस्ड मूंगफली तेल',
      addedSugar: 0,
      dietTags: ['Low Sugar'],
      nut: [425, 7.8, 49, 21.8, 4.2, 2.6, 610, 4.3, ['Gluten (Wheat)']],
      links: [
        [ingPotatoOnion, '95g spiced onion mix', '95g मसालेदार प्याज'],
        [ingAtta, '65g flaky crust', '65g खस्ता आटा'],
        [ingGroundnutOil, '19ml frying absorption', '19ml तलने का तेल'],
      ],
    },
    {
      cat: catSnacks,
      name_en: 'Pav Bhaji',
      name_hi: 'पाव भाजी',
      desc_en: 'Slow-mashed mixed vegetable bhaji finished with pasteurized butter and two soft toasted pav buns.',
      desc_hi: 'ताज़ी सब्ज़ियों की मसालेदार भाजी मक्खन और दो हल्के सिके पाव बन के साथ।',
      price: 130,
      pkg: 12,
      img: IMG_SNACKS,
      veg: 1,
      vegan: 0,
      weight: 340,
      pieces: '2 buttered pav + 220g bhaji',
      servingLabel: '1 full plate (340g)',
      method: 'Roasted',
      prep: 'Bhaji Fresh Daily · Pav Toasted to Order',
      oil_en: 'Pasteurized Table Butter (16g)',
      oil_hi: 'पाश्चराइज्ड मक्खन (16g)',
      addedSugar: 0,
      dietTags: ['Weight Gain', 'Balanced Diet'],
      nut: [470, 11.2, 62, 19.5, 10.6, 5.2, 790, 6.8, ['Gluten (Wheat)', 'Dairy']],
      links: [
        [ingPotatoOnion, '130g potato & onion', '130g आलू व प्याज'],
        [ingTomato, '70g tomato mash', '70g टमाटर'],
        [ingPav, '2 fresh pav buns', '2 ताज़ा पाव बन'],
        [ingButter, '16g butter', '16g मक्खन'],
      ],
    },
    {
      cat: catSnacks,
      name_en: 'Assorted Pakora',
      name_hi: 'मिक्स पकोड़ा',
      desc_en: 'Crisp gram-flour fritters of onion, potato, and spinach served hot with mint-coriander chutney.',
      desc_hi: 'प्याज, आलू और पालक के बेसन पकोड़े, ताज़ी पुदीना-धनिया चटनी के साथ।',
      price: 90,
      pkg: 10,
      img: IMG_SNACKS,
      veg: 1,
      vegan: 1,
      weight: 210,
      pieces: '8–10 pieces + chutney',
      servingLabel: '1 plate (180g pakora + 30g chutney)',
      method: 'Fried',
      prep: 'Freshly Fried to Order',
      oil_en: 'Cold-Pressed Groundnut Oil',
      oil_hi: 'कोल्ड-प्रेस्ड मूंगफली तेल',
      addedSugar: 0,
      dietTags: ['Low Sugar'],
      nut: [360, 10.4, 38, 18.2, 3.2, 2.0, 480, 5.5, []],
      links: [
        [ingBesan, '75g gram flour', '75g बेसन'],
        [ingPotatoOnion, '85g sliced veg', '85g कटे आलू-प्याज'],
        [ingHerbs, '30g chutney', '30g हरी चटनी'],
      ],
    },

    // Meals & Thalis
    {
      cat: catMeals,
      name_en: 'Veg Biryani',
      name_hi: 'वेज बिरयानी',
      desc_en: 'Fragrant long-grain basmati rice layered with seasonal vegetables, whole spices, cashews, and mint raita.',
      desc_hi: 'साबुत मसालों, मौसमी सब्ज़ियों और काजू के साथ दम पकी बासमती वेज बिरयानी, रायता के साथ।',
      price: 190,
      pkg: 15,
      img: IMG_BIRYANI,
      veg: 1,
      vegan: 0,
      weight: 420,
      pieces: '1 handi bowl + 80g raita',
      servingLabel: '340g biryani + 80g curd raita',
      method: 'Steamed',
      prep: 'Dum Cooked in Fresh Batches',
      oil_en: 'Cold-Pressed Groundnut Oil & Ghee (12ml)',
      oil_hi: 'मूंगफली तेल व घी (12ml)',
      addedSugar: 0,
      dietTags: ['Balanced Diet'],
      nut: [455, 11.8, 69, 14.2, 4.1, 3.8, 620, 6.4, ['Dairy', 'Tree Nuts (Cashew)']],
      links: [
        [ingRice, '200g cooked basmati', '200g बासमती चावल'],
        [ingCurd, '80ml raita & marinade', '80ml दही रायता'],
        [ingCashew, '12g roasted cashew', '12g भुना काजू'],
        [ingHerbs, '15g mint & coriander', '15g पुदीना व धनिया'],
      ],
    },
    {
      cat: catMeals,
      name_en: 'Jeera Rice',
      name_hi: 'जीरा राइस',
      desc_en: 'Fluffy steamed basmati rice lightly tempered with roasted cumin seeds and fresh coriander.',
      desc_hi: 'भुने जीरे और ताज़े धनिये के तड़के वाले खिले हुए बासमती चावल।',
      price: 110,
      pkg: 10,
      img: IMG_THALI,
      veg: 1,
      vegan: 1,
      weight: 260,
      pieces: '1 full bowl (260g)',
      servingLabel: '1 bowl (260g)',
      method: 'Boiled',
      prep: 'Freshly Tempered to Order',
      oil_en: 'Cold-Pressed Groundnut Oil (6ml)',
      oil_hi: 'कोल्ड-प्रेस्ड मूंगफली तेल (6ml)',
      addedSugar: 0,
      dietTags: ['Weight Loss', 'Low Sugar', 'Low Fat', 'Low Sodium'],
      nut: [285, 5.8, 54, 5.2, 0.9, 0.4, 240, 1.8, []],
      links: [
        [ingRice, '240g steamed basmati', '240g बासमती चावल'],
        [ingGroundnutOil, '6ml cumin tempering', '6ml जीरा तड़का'],
        [ingHerbs, '5g fresh coriander', '5g हरा धनिया'],
      ],
    },
    {
      cat: catMeals,
      name_en: 'Classic Indian Thali',
      name_hi: 'क्लासिक भारतीय थाली',
      desc_en: 'Complete wholesome meal with Dal Tadka, Paneer Curry, Jeera Rice, 3 Whole-Wheat Rotis, Raita & Salad.',
      desc_hi: 'दाल तड़का, पनीर सब्ज़ी, जीरा राइस, 3 गेहूँ की रोटियाँ, रायता और ताज़ा सलाद की संपूर्ण थाली।',
      price: 240,
      pkg: 20,
      img: IMG_THALI,
      veg: 1,
      vegan: 0,
      weight: 680,
      pieces: 'Dal + Paneer + Rice + 3 Rotis + Raita + Salad',
      servingLabel: '1 complete thali platter (680g)',
      method: 'Boiled',
      prep: 'Freshly Assembled · Rotis Baked to Order',
      oil_en: 'Cold-Pressed Groundnut Oil & Butter',
      oil_hi: 'मूंगफली तेल व मक्खन',
      addedSugar: 0,
      dietTags: ['Weight Gain', 'High Protein', 'Balanced Diet'],
      nut: [740, 26.4, 98, 24.8, 8.9, 6.4, 980, 13.5, ['Gluten (Wheat)', 'Dairy']],
      links: [
        [ingToorDal, '70g dal tadka', '70g दाल तड़का'],
        [ingPaneer, '75g paneer curry', '75g पनीर सब्ज़ी'],
        [ingRice, '130g jeera rice', '130g जीरा राइस'],
        [ingAtta, '110g 3 whole-wheat rotis', '110g 3 गेहूँ की रोटी'],
        [ingCurd, '80ml raita', '80ml रायता'],
      ],
    },

    // Beverages
    {
      cat: catBev,
      name_en: 'Sweet Punjabi Lassi',
      name_hi: 'मीठी पंजाबी लस्सी',
      desc_en: 'Thick churned fresh curd lassi lightly sweetened with cane sugar and topped with crushed pistachios.',
      desc_hi: 'ताज़े दही से मथी गाढ़ी मीठी पंजाबी लस्सी पिस्ता गार्निश के साथ।',
      price: 80,
      pkg: 10,
      img: IMG_BIRYANI,
      veg: 1,
      vegan: 0,
      weight: 300,
      pieces: '1 tall steel glass (300ml)',
      servingLabel: '300ml glass',
      method: 'Raw/Chilled',
      prep: 'Freshly Churned to Order',
      oil_en: 'No Cooking Oil',
      oil_hi: 'कोई तेल नहीं',
      addedSugar: 1,
      dietTags: ['Weight Gain', 'High Protein'],
      nut: [245, 9.8, 32, 8.4, 5.2, 24.0, 115, 0.4, ['Dairy', 'Tree Nuts (Pistachio)']],
      links: [
        [ingCurd, '240ml fresh curd', '240ml ताज़ा दही'],
        [ingCashew, '5g nut garnish', '5g ड्राई फ्रूट'],
      ],
    },
    {
      cat: catBev,
      name_en: 'Masala Chaas',
      name_hi: 'मसाला छाछ',
      desc_en: 'Refreshing spiced buttermilk churned with roasted cumin, mint, coriander, and rock salt.',
      desc_hi: 'भुना जीरा, पुदीना, धनिया और सेंधा नमक वाली ताज़गी भरी मसाला छाछ।',
      price: 45,
      pkg: 8,
      img: IMG_BIRYANI,
      veg: 1,
      vegan: 0,
      weight: 280,
      pieces: '1 glass (280ml)',
      servingLabel: '280ml glass',
      method: 'Raw/Chilled',
      prep: 'Freshly Churned to Order',
      oil_en: 'No Cooking Oil',
      oil_hi: 'कोई तेल नहीं',
      addedSugar: 0,
      dietTags: ['Weight Loss', 'Low Sugar', 'Low Fat', 'Diabetic-Friendly Options', 'Balanced Diet'],
      nut: [68, 3.6, 6.2, 2.8, 1.7, 3.8, 290, 0.3, ['Dairy']],
      links: [
        [ingCurd, '130ml curd + RO water', '130ml दही व आरओ पानी'],
        [ingHerbs, '6g fresh mint', '6g ताज़ा पुदीना'],
      ],
    },
    {
      cat: catBev,
      name_en: 'Kulhad Masala Chai',
      name_hi: 'कुल्हड़ मसाला चाय',
      desc_en: 'Brewed Assam CTC tea simmered with whole milk, fresh ginger, green cardamom, and served in an earthen kulhad.',
      desc_hi: 'अदरक और हरी इलायची के साथ उबली असम चाय, मिट्टी के कुल्हड़ में।',
      price: 35,
      pkg: 6,
      img: IMG_BIRYANI,
      veg: 1,
      vegan: 0,
      weight: 150,
      pieces: '1 clay kulhad (150ml)',
      servingLabel: '150ml kulhad',
      method: 'Boiled',
      prep: 'Freshly Brewed to Order',
      oil_en: 'No Cooking Oil',
      oil_hi: 'कोई तेल नहीं',
      addedSugar: 1,
      dietTags: ['Low Fat', 'Low Sodium'],
      nut: [95, 3.2, 13.5, 3.1, 1.9, 10.5, 45, 0.0, ['Dairy']],
      links: [
        [ingCurd, '90ml whole milk', '90ml ताज़ा दूध'],
        [ingTeaSpices, '6g Assam tea & ginger', '6g असम चाय व अदरक'],
      ],
    },
    {
      cat: catBev,
      name_en: 'Fresh Lime Water',
      name_hi: 'ताज़ा नींबू पानी',
      desc_en: 'Chilled RO-purified water with freshly squeezed kagzi lemon and a pinch of roasted cumin & black salt.',
      desc_hi: 'ताज़े कागज़ी नींबू, भुने जीरे और काले नमक वाला ठंडा आरओ नींबू पानी।',
      price: 40,
      pkg: 6,
      img: IMG_BIRYANI,
      veg: 1,
      vegan: 1,
      weight: 280,
      pieces: '1 glass (280ml)',
      servingLabel: '280ml glass (Unsweetened option available)',
      method: 'Raw/Chilled',
      prep: 'Squeezed Fresh to Order',
      oil_en: 'No Cooking Oil',
      oil_hi: 'कोई तेल नहीं',
      addedSugar: 0,
      dietTags: ['Weight Loss', 'Low Sugar', 'Low Fat', 'Low Sodium', 'Diabetic-Friendly Options'],
      nut: [28, 0.3, 6.8, 0.1, 0.0, 1.5, 165, 0.2, []],
      links: [
        [ingLemon, '1 whole fresh lemon', '1 ताज़ा नींबू'],
        [ingHerbs, '3g mint leaf', '3g पुदीना पत्ती'],
      ],
    },
  ];

  for (const d of seedDishes) {
    const dishId = Number(
      insertDish.run(
        d.cat,
        d.name_en,
        d.name_hi,
        d.desc_en,
        d.desc_hi,
        d.price,
        5,
        d.pkg,
        d.img,
        1,
        d.veg,
        d.vegan,
        d.weight,
        d.pieces,
        d.servingLabel,
        d.method,
        d.prep,
        d.oil_en,
        d.oil_hi,
        0,
        d.addedSugar,
        0,
        'Single-batch daily oil; discarded after max 2 frying cycles & never topped up.',
        'दैनिक सिंगल-बैच तेल; अधिकतम 2 तलने के चक्र के बाद बदला जाता है।',
        JSON.stringify(d.dietTags)
      ).lastInsertRowid
    );
    insertNut.run(
      dishId,
      d.nut[0],
      d.nut[1],
      d.nut[2],
      d.nut[3],
      d.nut[4],
      d.nut[5],
      d.nut[6],
      d.nut[7],
      JSON.stringify(d.nut[8])
    );
    for (const [ingId, qEn, qHi] of d.links) {
      insertLink.run(dishId, ingId, qEn, qHi);
    }
  }

  // 5. Hygiene Records (All required kitchen, storage, linen & dining zones)
  const insertHyg = db.prepare(`
    INSERT INTO hygiene_records (
      area_key, area_name_en, area_name_hi, photo_url, photo_uploaded_at, captured_at, gps_coords,
      cleaning_status, temp_celsius, verification_source, verification_status,
      inspector_notes_en, inspector_notes_hi, verified_by, verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const todayMorning = `${isoDateOffset(0)} 08:15`;
  const yesterday = `${isoDateOffset(-1)} 19:30`;

  insertHyg.run('cooking', 'Cooking Area', 'खाना पकाने का क्षेत्र', '/src/assets/images/kitchen_hygiene_clean_1797585119831.jpg', todayMorning, todayMorning, '26.9124° N, 75.7873° E', 'Sanitized & Exhaust Degreased', null, 'INDEPENDENTLY_VERIFIED', 'VERIFIED', 'Quarterly third-party FSSAI audit passed with clean steel surfaces and food-grade oil logs.', 'तीसरे पक्ष के FSSAI ऑडिट में सभी स्टील सतहें व तेल लॉग सत्यापित।', 'Supervisor Audit', todayMorning);
  insertHyg.run('refrigerators', 'Refrigerators & Freezers', 'रेफ्रिजरेटर व फ्रीज़र', '/src/assets/images/hygiene_refrigerator_1797589660213.jpg', todayMorning, todayMorning, '26.9124° N, 75.7873° E', 'Defrosted & Gasket Cleaned', 3.2, 'INDEPENDENTLY_VERIFIED', 'VERIFIED', 'Digital probe confirmed dairy chiller at 3.2°C with covered labeled stainless gastronorm pans.', 'डिजिटल जांच में चिलर 3.2°C व ढके हुए लेबल स्टील कंटेनर दर्ज।', 'Supervisor Audit', todayMorning);
  insertHyg.run('milk_ice_veg_storage', 'Milk, Ice & Vegetables Storage', 'दूध, बर्फ व सब्ज़ी कोल्ड स्टोरेज', '/src/assets/images/hygiene_milk_ice_veg_1797589660979.jpg', todayMorning, todayMorning, '26.9124° N, 75.7873° E', 'Segregated Cold-Chain Zones Verified', 2.8, 'INDEPENDENTLY_VERIFIED', 'VERIFIED', 'Milk stored in sealed SS cans with date tags, ice kept in covered food-grade bin with dedicated scoop, and fresh vegetables in perforated breathable crates.', 'दूध सील्ड स्टील केन में, बर्फ ढके फूड-ग्रेड बिन में स्कूप सहित, और ताज़ी सब्ज़ियाँ हवादार क्रेट में संग्रहीत।', 'Supervisor Audit', todayMorning);
  insertHyg.run('raw_storage', 'Raw-Material Storage', 'कच्चा माल भंडारण', '/src/assets/images/hygiene_raw_storage_1797589659795.jpg', todayMorning, todayMorning, '26.9124° N, 75.7873° E', 'FIFO Labeled & Elevated Racks', 19.5, 'RESTAURANT_RECORDED', 'VERIFIED', 'All dry grains stored 15cm above floor on stainless pallets in airtight containers with purchase & expiry tags.', 'सभी अनाज फर्श से 15 सेमी ऊपर एयरटाइट डिब्बों में दिनांक लेबल सहित।', 'Supervisor Audit', todayMorning);
  insertHyg.run('dishwashing', 'Dishwashing Area', 'बर्तन धोने का क्षेत्र', '/src/assets/images/hygiene_dishwashing_1797589659405.jpg', todayMorning, todayMorning, '26.9124° N, 75.7873° E', 'Hot Water Rinse (68°C) Active', null, 'INDEPENDENTLY_VERIFIED', 'VERIFIED', '3-compartment sink workflow (wash, rinse, hot sanitize) verified.', 'तीन-सिंक प्रणाली (धोना, खंगालना, गर्म सैनिटाइज़) सत्यापित।', 'Supervisor Audit', todayMorning);
  insertHyg.run('kitchen_linen', 'Kitchen Linen & Towels', 'रसोई लिनेन व तौलिया भंडार', '/src/assets/images/hygiene_kitchen_linen_1797589660107.jpg', todayMorning, todayMorning, '26.9124° N, 75.7873° E', 'Laundered, Color-Coded & Sealed', null, 'RESTAURANT_RECORDED', 'VERIFIED', 'Freshly laundered aprons, color-coded microfiber cloths, and sealed hygienic wipes stored on steel racks.', 'धुले हुए एप्रन, रंग-कोडित कपड़े और सील्ड तौलिये स्टील रैक पर सुरक्षित।', 'Supervisor Audit', todayMorning);
  insertHyg.run('water_storage', 'Water Storage', 'जल भंडारण (RO)', '', '', yesterday, '26.9124° N, 75.7873° E', 'RO Plant TDS 64 ppm Checked', 18.0, 'INDEPENDENTLY_VERIFIED', 'VERIFIED', 'Food-grade SS-304 water tank flushed; NABL lab potability report valid.', 'स्टील टैंक की सफाई व NABL जल शुद्धता रिपोर्ट वैध।', 'Supervisor Audit', yesterday);
  insertHyg.run('waste_disposal', 'Waste-Disposal Area', 'कचरा निस्तारण क्षेत्र', '/src/assets/images/hygiene_waste_disposal_1797589660360.jpg', todayMorning, todayMorning, '26.9124° N, 75.7873° E', 'Covered Wet/Dry Pedal Bins Cleared', null, 'RESTAURANT_RECORDED', 'VERIFIED', 'Segregated green compost and blue dry recyclable foot-pedal bins sanitized on tiled wash bay.', 'गीले व सूखे कचरे के ढके हुए पैडल बिन व सैनिटाइज़्ड फर्श सत्यापित।', 'Supervisor Audit', todayMorning);
  insertHyg.run('dining', 'Dining Area', 'भोजन कक्ष', '/src/assets/images/hero_indian_thali_1797585117212.jpg', todayMorning, todayMorning, '26.9124° N, 75.7873° E', 'Tables & Floor Sanitized', 24.0, 'INDEPENDENTLY_VERIFIED', 'VERIFIED', 'Clean ventilated seating, handwash basin stocked with liquid soap and clean towels.', 'हवादार बैठने की व्यवस्था, हैंडवॉश बेसिन में साबुन व तौलिया उपलब्ध।', 'Supervisor Audit', todayMorning);

  // 6. Cleaning Checklists
  const insertCheck = db.prepare(`
    INSERT INTO cleaning_checklists (task_en, task_hi, area_name_en, frequency, last_completed_at, completed_by, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertCheck.run('Degrease cooking hood filters & gas burners', 'चिमनी फिल्टर व गैस बर्नर की सफाई', 'Cooking Area', 'Daily (Morning & Night)', todayMorning, 'Ramesh K. (Head Cook)', 'VERIFIED');
  insertCheck.run('Sanitize stainless steel prep boards (colour-coded)', 'स्टील व चॉपिंग बोर्ड सैनिटाइज़ करना', 'Cooking Area', 'Every 4 Hours', todayMorning, 'Sunita D. (Prep Lead)', 'VERIFIED');
  insertCheck.run('Flush RO membrane & log TDS reading', 'आरओ मेम्ब्रेन फ्लश व टीडीएस जांच', 'Water Storage', 'Daily', todayMorning, 'Mahesh V. (Steward)', 'VERIFIED');
  insertCheck.run('Deep scrub wet-waste bin bay with disinfectant', 'कचरा क्षेत्र की कीटाणुनाशक धुलाई', 'Waste-Disposal Area', 'Daily (Evening)', yesterday, 'Mahesh V. (Steward)', 'PENDING');

  // 7. Temperature Logs
  const insertTemp = db.prepare(`
    INSERT INTO temperature_logs (unit_name_en, unit_name_hi, recorded_temp_c, target_range, recorded_at, recorded_by, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertTemp.run('Dairy & Paneer Chiller #1', 'डेयरी व पनीर चिलर #1', 3.2, '1°C – 4°C', todayMorning, 'Sunita D.', 'VERIFIED');
  insertTemp.run('Batter & Chutney Cold Vat #2', 'बैटर व चटनी फ्रिज #2', 3.8, '2°C – 5°C', todayMorning, 'Sunita D.', 'VERIFIED');
  insertTemp.run('Deep Freezer (Butter & Peas Backup)', 'डीप फ्रीज़र', -18.4, '-18°C to -22°C', todayMorning, 'Ramesh K.', 'VERIFIED');
  insertTemp.run('Dry Grain Storage Room', 'सूखा अनाज भंडार कक्ष', 19.5, '15°C – 24°C', todayMorning, 'Ramesh K.', 'VERIFIED');

  // 8. Certifications
  const insertCert = db.prepare(`
    INSERT INTO certifications (
      title_en, title_hi, doc_type, registration_number, issued_by, valid_from, valid_until,
      verification_source, verification_status, summary_en, summary_hi
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertCert.run(
    'FSSAI State Food Business License',
    'FSSAI राज्य खाद्य व्यापार लाइसेंस',
    'FSSAI License',
    '12226026000482',
    'Food Safety & Standards Authority of India (Rajasthan)',
    '2025-04-01',
    '2028-03-31',
    'INDEPENDENTLY_VERIFIED',
    'VERIFIED',
    'Valid Class-A restaurant license verified against FoSCoS public registry.',
    'FoSCoS पोर्टल से सत्यापित वैध रेस्टोरेंट खाद्य लाइसेंस।'
  );
  insertCert.run(
    'NABL Drinking & Cooking Water Quality Report',
    'NABL पेय व खाना पकाने के पानी की जांच रिपोर्ट',
    'Water Quality Report',
    'WQR-JPR-2026-884',
    'Jaipur Analytical NABL Accredited Lab',
    isoDateOffset(-35),
    isoDateOffset(145),
    'INDEPENDENTLY_VERIFIED',
    'VERIFIED',
    'IS 10500:2012 compliant. E. coli absent, TDS 64 mg/L, pH 7.3.',
    'IS 10500 मानक के अनुरूप। बैक्टीरिया मुक्त, TDS 64 mg/L, pH 7.3।'
  );
  insertCert.run(
    'Quarterly Pest-Control Treatment Record',
    'त्रैमासिक कीट-नियंत्रण उपचार प्रमाणपत्र',
    'Pest Control',
    'PC-2026-Q4-119',
    'SafeGuard Eco Pest Services',
    isoDateOffset(-22),
    isoDateOffset(68),
    'RESTAURANT_UPLOADED',
    'VERIFIED',
    'Food-safe gel baiting & drain barrier treatment across kitchen and store room.',
    'रसोई व भंडार कक्ष में खाद्य-सुरक्षित कीट-नियंत्रण उपचार।'
  );
  insertCert.run(
    'FoSTaC Food-Handler Hygiene Training',
    'FoSTaC खाद्य संचालक स्वच्छता प्रशिक्षण',
    'Training Record',
    'FOSTAC-RJ-44102',
    'FSSAI FoSTaC Empanelled Partner',
    isoDateOffset(-90),
    isoDateOffset(275),
    'INDEPENDENTLY_VERIFIED',
    'VERIFIED',
    'All 6 kitchen & service staff completed Level-2 Catering Hygiene Certification.',
    'सभी 6 रसोई व सेवा कर्मियों का स्तर-2 स्वच्छता प्रशिक्षण पूर्ण।'
  );

  // 9. Food Wastage Logs (Multi-month for Chart.js monthly summary)
  const insertWaste = db.prepare(`
    INSERT INTO food_wastage (
      date, item_name_en, item_name_hi, category, quantity_kg, reason_en, reason_hi, disposal_method_en, disposal_method_hi, recorded_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertWaste.run(isoDateOffset(-1), 'Vegetable Peel & Coriander Stems', 'सब्ज़ी छिलके व धनिया डंठल', 'PREP_TRIM', 3.4, 'Normal daily fresh produce trimming', 'दैनिक सब्ज़ी छंटाई के छिलके', 'Municipal Organic Compost Bin', 'नगर निगम जैविक खाद बिन', 'Sunita D.');
  insertWaste.run(isoDateOffset(-2), 'Quarantined Tamarind Pulp Batch #T-11', 'क्वारंटीन इमली पल्प #T-11', 'INGREDIENT_EXPIRED', 1.2, 'Passed recorded shelf-life date; discarded before use', 'निर्धारित एक्सपायरी तिथि पूर्ण; उपयोग से पहले नष्ट', 'Sealed Wet-Waste Disposal', 'सील्ड गीला कचरा निस्तारण', 'Ramesh K.');
  insertWaste.run(isoDateOffset(-4), 'Closing Hour Steamed Rice & Dal', 'रात्रि समापन बचा चावल व दाल', 'PREPARED_LEFTOVER', 1.8, 'End-of-day buffer not served next day (Zero-Reheat Policy)', 'दिन के अंत का शेष भोजन (पुनः गर्म न करने की नीति)', 'Certified Animal Feed / Compost', 'पशु आहार / जैविक खाद', 'Ramesh K.');
  insertWaste.run('2026-11-24', 'Daily Kitchen Prep Trimmings', 'दैनिक रसोई सब्ज़ी छंटाई', 'PREP_TRIM', 28.5, 'Monthly vegetable peeling & stem trims', 'मासिक सब्ज़ी छंटाई', 'Composted', 'जैविक खाद', 'Sunita D.');
  insertWaste.run('2026-11-28', 'Leftover Closing Batches (Nov Total)', 'नवंबर समापन शेष भोजन', 'PREPARED_LEFTOVER', 11.2, 'Zero next-day leftover reuse policy', 'अगले दिन पुन: उपयोग न करने की नीति', 'Organic Compost & Feed', 'खाद व पशु आहार', 'Ramesh K.');
  insertWaste.run('2026-10-29', 'October Kitchen Trimmings & Spoilage', 'अक्टूबर रसोई छंटाई व अपशिष्ट', 'PREP_TRIM', 34.0, 'Fresh produce trims & 2kg expired dairy curd', 'सब्ज़ी छंटाई व 2kg एक्सपायर दही', 'Composted', 'जैविक खाद', 'Ramesh K.');
  insertWaste.run('2026-09-27', 'September Kitchen Trimmings & Leftovers', 'सितंबर रसोई अपशिष्ट', 'PREPARED_LEFTOVER', 38.4, 'Peak festival month prep trim & closing batch', 'त्योहार माह की छंटाई व शेष भोजन', 'Composted', 'जैविक खाद', 'Ramesh K.');

  // 10. Sample Orders (so Reports & Verified Reviews work immediately)
  const insertOrder = db.prepare(`
    INSERT INTO orders (
      order_code, customer_id, customer_name, customer_phone, order_type, table_or_address,
      status, subtotal, gst_amount, packaging_fee, total_amount, payment_method, payment_status, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertOrderItem = db.prepare(`
    INSERT INTO order_items (order_id, dish_id, dish_name_en, dish_name_hi, quantity, unit_price, line_total)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const o1 = Number(
    insertOrder.run(
      'TB-1041', null, 'Rohan Sharma', '98290-44120', 'DINE_IN', 'Table 4',
      'COMPLETED', 360, 18, 0, 378, 'UPI', 'PAID', 'Less spicy paneer please',
      `${isoDateOffset(-1)} 13:15:00`, `${isoDateOffset(-1)} 13:42:00`
    ).lastInsertRowid
  );
  insertOrderItem.run(o1, 2, 'Paneer Butter Masala', 'पनीर बटर मसाला', 1, 220, 220);
  insertOrderItem.run(o1, 1, 'Dal Tadka', 'दाल तड़का', 1, 140, 140);

  const o2 = Number(
    insertOrder.run(
      'TB-1042', null, 'Ananya Verma', '94142-88310', 'TAKEAWAY', 'Pickup Counter',
      'COMPLETED', 220, 11, 22, 253, 'UPI', 'PAID', '',
      `${isoDateOffset(0)} 11:20:00`, `${isoDateOffset(0)} 11:38:00`
    ).lastInsertRowid
  );
  insertOrderItem.run(o2, 7, 'Masala Dosa', 'मसाला डोसा', 1, 130, 130);
  insertOrderItem.run(o2, 6, 'Idli Sambar', 'इडली सांभर', 1, 90, 90);

  // 11. Verified Reviews (Customer PII masked in display name)
  const insertReview = db.prepare(`
    INSERT INTO reviews (
      order_id, customer_id, customer_display_name, dish_id,
      taste_rating, quality_rating, hygiene_rating, service_rating, value_rating,
      comment, verified_order, staff_reply, replied_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertReview.run(
    o1, null, 'R*** Sharma', 2, 5, 5, 5, 4, 5,
    'Loved being able to check the paneer purchase date and exact butter quantity before ordering. Fresh and light on the stomach.',
    1,
    'Thank you Rohan! Our paneer arrives every morning from Jaipur Dairy Co-op and is kept at 3°C.',
    `${isoDateOffset(-1)} 16:00:00`,
    `${isoDateOffset(-1)} 14:30:00`
  );
  insertReview.run(
    o2, null, 'A*** Verma', 7, 5, 5, 5, 5, 5,
    'Zero hidden packaging surprises — the ₹12 + ₹10 container fee was shown upfront before checkout, and the dosa was crisp.',
    1,
    '',
    '',
    `${isoDateOffset(0)} 12:10:00`
  );

  // 12. Complaints (Transparent Resolution History)
  const insertComp = db.prepare(`
    INSERT INTO complaints (
      order_id, customer_id, customer_display_name, category, subject, description, status, resolution_notes, resolved_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertComp.run(
    o2, null, 'A*** Verma', 'Packaging', 'Sambar lid slightly loose on takeaway',
    'The sambar container lid had a minor leak inside the paper bag.',
    'RESOLVED',
    'Switched takeaway liquid containers to double-seal tamper-lock lids and added ₹20 wallet credit.',
    `${isoDateOffset(0)} 12:45:00`,
    `${isoDateOffset(0)} 12:15:00`
  );
  insertComp.run(
    null, null, 'V*** Mehta', 'Nutrition & Labeling', 'Request for unsweetened Lassi option on menu',
    'Would appreciate a zero-added-sugar salted/plain lassi toggle for diabetic family members.',
    'INVESTIGATING',
    'Kitchen team testing unsweetened lassi SKU and updating nutrition card for next menu revision.',
    '',
    `${isoDateOffset(-1)} 18:20:00`
  );
}
