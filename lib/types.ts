import type { Role, Tier, OrderStatus } from './domain';

export interface Profile {
  id: string; email: string; name: string; phone: string; member_no: number;
  role: Role; status: 'pending' | 'active' | 'blocked'; qr_version: number; created_at: string;
  dni?: string; birth_date?: string | null; shirt_size?: string; adult_confirmed?: boolean;
  quota_tier: Tier; quota_status: 'pending' | 'paid'; quota_year?: number | null;
}
export interface Party {
  id: string; title: string; description: string; starts_at: string; place: string;
  extra_price_cents: number; map_url?: string; zone?: string;
  drinks_included: number; alcohol_included: number; active: boolean;
}
export interface Registration {
  id: string; party_id: string; user_id: string; tier: Tier; price_cents: number;
  payment_status: 'pending' | 'paid' | 'free';
}
export interface Product {
  id: string; name: string; description: string; price_cents: number; sizes: string[];
  image_url: string; active: boolean; is_example: boolean; sort: number; stock: number | null;
}
export interface OrderItem { id: string; name: string; size: string; qty: number; unit_cents: number }
export interface Order {
  id: string; user_id: string; status: OrderStatus; total_cents: number;
  payment_provider: string; payment_ref: string; note: string; pickup?: string; created_at: string; items: OrderItem[];
}
export interface Payment {
  id: string; kind: 'quota' | 'order'; order_id?: string | null; tier?: string | null;
  quota_year?: number | null; amount_cents: number; currency: string;
  status: 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled' | 'refunded';
  provider: string; paid_at?: string | null; created_at: string;
}
export interface Scan {
  id: string; party_id: string; user_id: string | null; scanned_by: string | null;
  kind: string; result: string; created_at: string;
}
export interface GalleryItem { id: string; title: string; image_url: string; sort: number; active: boolean }
export interface AppState {
  me: Profile; pendingApproval?: boolean;
  settings: Record<string, any>;
  parties: Party[]; products: Product[]; gallery: GalleryItem[];
  myRegistrations: Registration[]; myOrders: Order[]; myPayments?: Payment[];
  paymentConfig?: { stripe: boolean; stripeWebhook: boolean; appUrl: string };
  users?: Profile[]; importedMembers?: any[]; importedOrders?: any[]; registrations?: Registration[]; orders?: Order[]; scans?: Scan[];
  program?: any[]; collas?: any[]; events?: any[]; results?: any[]; bets?: any[]; myBets?: any[];
  shifts?: any[]; shiftSignups?: any[]; photos?: any[]; announcements?: any[]; trophies?: any[];
}
