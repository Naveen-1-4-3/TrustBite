export type Lang = 'en' | 'hi';
export type Theme = 'light' | 'dark';
export type UserRole = 'CUSTOMER' | 'STAFF' | 'SUPERVISOR' | 'OWNER';

export type StaffPermission =
  | 'manage_orders'
  | 'manage_menu'
  | 'manage_inventory'
  | 'manage_hygiene'
  | 'manage_safety'
  | 'manage_waste'
  | 'manage_feedback'
  | 'view_reports'
  | 'verify_records';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  staff_code?: string;
  permissions: StaffPermission[];
}

export interface MenuCategory {
  id: number;
  slug: string;
  name_en: string;
  name_hi: string;
  sort_order: number;
}

export interface DishIngredientLink {
  dish_id: number;
  ingredient_id: number;
  quantity_label_en: string;
  quantity_label_hi: string;
  name_en: string;
  name_hi: string;
  unit: string;
  stock_qty: number;
  purchase_date: string;
  expiry_date: string;
  storage_condition_en: string;
  storage_condition_hi: string;
  is_frozen: number | boolean;
  supplier_name: string | null;
  supplier_location: string | null;
  supplier_fssai: string | null;
  freshness_status: 'Fresh' | 'Nearing Expiry' | 'Expired';
  days_remaining: number;
}

export interface Dish {
  id: number;
  category_id: number;
  name_en: string;
  name_hi: string;
  description_en: string;
  description_hi: string;
  base_price: number;
  gst_percent: number;
  packaging_charge: number;
  gst_amount: number;
  dine_in_total: number;
  takeaway_total: number;
  image_url: string;
  available: boolean;
  is_veg: boolean;
  is_vegan: boolean;
  serving_weight_g: number;
  pieces_per_serving: string;
  standardized_serving_label: string;
  cooking_method: 'Fried' | 'Steamed' | 'Grilled' | 'Roasted' | 'Boiled' | 'Raw/Chilled';
  prep_style: string;
  cooking_oil_en: string;
  cooking_oil_hi: string;
  uses_frozen: boolean;
  added_sugar: boolean;
  artificial_color: boolean;
  oil_reuse_policy_en: string;
  oil_reuse_policy_hi: string;
  diet_tags: string[];
  calories: number;
  protein_g: number;
  carbs_g: number;
  total_fat_g: number;
  saturated_fat_g: number;
  sugar_g: number;
  sodium_mg: number;
  fiber_g: number;
  allergens: string[];
  ingredients: DishIngredientLink[];
  image_verified?: boolean;
  image_approved?: boolean;
  image_expired?: boolean;
  photo_uploaded_at?: string;
  verified_by?: string;
}

export interface Supplier {
  id: number;
  name: string;
  contact_phone: string;
  fssai_reg: string;
  location: string;
  verified: number;
}

export interface IngredientRecord {
  id: number;
  name_en: string;
  name_hi: string;
  unit: string;
  stock_qty: number;
  min_threshold: number;
  purchase_date: string;
  expiry_date: string;
  storage_condition_en: string;
  storage_condition_hi: string;
  supplier_id: number | null;
  supplier_name: string | null;
  supplier_location: string | null;
  supplier_fssai: string | null;
  is_frozen: boolean;
  freshness_status: 'Fresh' | 'Nearing Expiry' | 'Expired';
  days_remaining: number;
  low_stock: boolean;
  linked_dishes: Array<{ id: number; name_en: string; name_hi: string }>;
  photo_url?: string;
  photo_uploaded_at?: string;
  image_approved?: boolean;
  image_expired?: boolean;
  verification_status?: 'PENDING' | 'VERIFIED' | 'REJECTED';
  submitted_by?: string;
  verified_by?: string;
  verified_at?: string;
}

export interface HygieneRecord {
  id: number;
  area_key: string;
  area_name_en: string;
  area_name_hi: string;
  photo_url: string;
  photo_uploaded_at?: string;
  image_approved?: boolean;
  image_expired?: boolean;
  captured_at: string;
  gps_coords: string;
  cleaning_status: string;
  temp_celsius: number | null;
  verification_source: 'RESTAURANT_RECORDED' | 'INDEPENDENTLY_VERIFIED';
  verification_status: 'VERIFIED' | 'PENDING' | 'REJECTED' | 'OVERDUE';
  inspector_notes_en: string;
  inspector_notes_hi: string;
  submitted_by?: string;
  verified_by?: string;
  verified_at?: string;
}

export interface CleaningChecklist {
  id: number;
  task_en: string;
  task_hi: string;
  area_name_en: string;
  frequency: string;
  last_completed_at: string;
  completed_by: string;
  status: 'VERIFIED' | 'PENDING' | 'OVERDUE';
}

export interface TemperatureLog {
  id: number;
  unit_name_en: string;
  unit_name_hi: string;
  recorded_temp_c: number;
  target_range: string;
  recorded_at: string;
  recorded_by: string;
  status: 'VERIFIED' | 'PENDING' | 'OVERDUE';
}

export interface Certification {
  id: number;
  title_en: string;
  title_hi: string;
  doc_type: string;
  registration_number: string;
  issued_by: string;
  valid_from: string;
  valid_until: string;
  verification_source: 'RESTAURANT_UPLOADED' | 'INDEPENDENTLY_VERIFIED';
  verification_status: 'VERIFIED' | 'PENDING' | 'REJECTED' | 'OVERDUE';
  summary_en: string;
  summary_hi: string;
  photo_url?: string;
  photo_uploaded_at?: string;
  image_approved?: boolean;
  image_expired?: boolean;
  submitted_by?: string;
  verified_by?: string;
  verified_at?: string;
}

export interface FoodWastageRecord {
  id: number;
  date: string;
  item_name_en: string;
  item_name_hi: string;
  category: 'INGREDIENT_EXPIRED' | 'PREPARED_LEFTOVER' | 'PREP_TRIM';
  quantity_kg: number;
  quantity?: number;
  unit?: string;
  reason_en: string;
  reason_hi: string;
  disposal_method_en: string;
  disposal_method_hi: string;
  recorded_by: string;
  photo_url?: string;
  photo_uploaded_at?: string;
  image_approved?: boolean;
  image_expired?: boolean;
  verification_status?: 'PENDING' | 'VERIFIED' | 'REJECTED';
  verified_by?: string;
  verified_at?: string;
}

export interface ReviewRecord {
  id: number;
  order_id: number | null;
  customer_display_name: string;
  dish_id: number | null;
  dish_name_en: string | null;
  dish_name_hi: string | null;
  taste_rating: number;
  quality_rating: number;
  hygiene_rating: number;
  service_rating: number;
  value_rating: number;
  comment: string;
  verified_order: number;
  staff_reply: string;
  replied_at: string;
  created_at: string;
}

export interface ComplaintRecord {
  id: number;
  order_id: number | null;
  customer_display_name: string;
  category: string;
  subject: string;
  description: string;
  status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED';
  resolution_notes: string;
  resolved_at: string;
  created_at: string;
}

export interface TransparencyMetrics {
  total_dishes: number;
  pct_dishes_with_ingredients: number;
  pct_dishes_with_nutrition: number;
  total_ingredients: number;
  pct_ingredients_with_expiry: number;
  fresh_ingredients_count: number;
  nearing_expiry_count: number;
  expired_ingredients_count: number;
  hygiene_records_total: number;
  hygiene_verified_count: number;
  hygiene_independently_verified_count: number;
  certifications_total: number;
  certifications_independently_verified: number;
  complaints_total: number;
  complaints_resolved: number;
  monthly_wastage: Array<{ month: string; total_kg: number }>;
}

export interface TransparencyData {
  ingredients: IngredientRecord[];
  suppliers: Supplier[];
  hygieneRecords: HygieneRecord[];
  cleaningChecklists: CleaningChecklist[];
  temperatureLogs: TemperatureLog[];
  certifications: Certification[];
  foodWastage: FoodWastageRecord[];
  reviews: ReviewRecord[];
  complaints: ComplaintRecord[];
  metrics: TransparencyMetrics;
}

export type OrderStatus = 'PLACED' | 'CONFIRMED' | 'PREPARING' | 'READY' | 'COMPLETED' | 'REJECTED';

export interface OrderItem {
  id: number;
  order_id: number;
  dish_id: number;
  dish_name_en: string;
  dish_name_hi: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface OrderRecord {
  id: number;
  order_code: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  order_type: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
  table_or_address: string;
  status: OrderStatus;
  subtotal: number;
  gst_amount: number;
  packaging_fee: number;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  notes: string;
  rejection_reason: string;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
}

export interface CartItem {
  dish: Dish;
  quantity: number;
}
