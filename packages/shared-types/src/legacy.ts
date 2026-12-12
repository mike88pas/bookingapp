// ============================================================
// TYPY ZASTANE (MVP z kwietnia 2026, kolekcje główne `bookings`,
// `trainers`, `services`...). Wszystko tutaj jest @deprecated.
//
// Zostają wyłącznie po to, żeby kod w `src/` i uśpiony kod Stripe,
// voucherów i pakietów dalej się kompilował. Nie rozwijać (zasada
// twarda nr 8). Nowy kod używa `Model.*` z `./model`.
// Do usunięcia po przepięciu frontendu (zadanie 8) i Functions (F1).
// ============================================================

import type { DayOfWeek } from './model/common';

/**
 * @deprecated Strukturalny odpowiednik `Timestamp` z SDK przeglądarki,
 * tylko dla typów zastanych. W nowym modelu: `Model.FirestoreTimestamp`.
 */
export interface LegacyTimestamp {
  readonly seconds: number;
  readonly nanoseconds: number;
  toDate(): Date;
  toMillis(): number;
}

type Timestamp = LegacyTimestamp;

// ============================================================
// Enums / unions
// ============================================================

/** @deprecated Zbędne w nowym modelu. */
export type Vertical = 'fitness' | 'beauty' | 'wellness';

/** @deprecated Kategorie definiuje salon: `Model.ServiceCategory`. */
export type ServiceCategory =
  | 'mma'
  | 'fitness'
  | 'yoga'
  | 'physio'
  | 'beauty'
  | 'other';

/** @deprecated Role są w custom claims: `Model.StaffRole`, `Model.StaffClaims`. */
export type UserRole = 'client' | 'trainer' | 'tenant_admin' | 'super_admin';

/** @deprecated Użyj `Model.BookingStatus`. */
export type BookingStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'cancelled_by_client'
  | 'cancelled_by_trainer'
  | 'no_show'
  | 'completed';

/** @deprecated Płatności uśpione (zasada twarda nr 8). */
export type PaymentMethod =
  | 'stripe_card'
  | 'blik'
  | 'p24'
  | 'cash'
  | 'package'
  | 'voucher';

/** @deprecated Płatności uśpione (zasada twarda nr 8). */
export type PaymentStatus =
  | 'none'
  | 'preauth'
  | 'captured'
  | 'refunded'
  | 'failed';

/** @deprecated Vouchery uśpione (Icebox). */
export type VoucherStatus =
  | 'pending_payment'
  | 'active'
  | 'redeemed'
  | 'expired'
  | 'refunded';

/** @deprecated Pakiety uśpione (Icebox). */
export type PackageStatus = 'active' | 'expired' | 'used_up' | 'refunded';

/** @deprecated Zbędne w wersji minimalnej (Icebox). */
export type LocationType = 'onsite' | 'online' | 'client_location';

/** @deprecated Model rozliczeń produktu nieustalony. */
export type TenantPlan = 'free' | 'starter' | 'pro';

/** @deprecated Płatności uśpione; ceny w nowym modelu są w groszach PLN. */
export type Currency = 'PLN' | 'EUR';

/** @deprecated Vouchery uśpione (Icebox). */
export type VoucherOccasion =
  | 'birthday'
  | 'christmas'
  | 'valentines'
  | 'other';

/** @deprecated Użyj `Model.MinuteRange` (minuty od północy). */
export interface TimeSlot {
  start: string; // ISO "HH:mm"
  end: string; // ISO "HH:mm"
}

/** @deprecated Treść salonu MMA — docelowo w konfiguracji motywu „cage". */
export interface PartnerClub {
  name: string;
  address: string;
  url?: string;
  logoUrl?: string;
}

// ============================================================
// Tenant
// ============================================================

/** @deprecated Użyj `Model.Tenant`. */
export interface Tenant {
  id: string;
  slug: string; // "milosz-mma"
  displayName: string;
  vertical: Vertical;
  ownerUid: string;
  stripeAccountId?: string;
  stripeOnboardingComplete: boolean;
  platformFeePct: number; // 15 default
  currency: Currency;
  timezone: string; // "Europe/Warsaw"
  locale: 'pl' | 'en';
  brandColor?: string;
  logoUrl?: string;
  coverUrl?: string;
  partnerClub?: PartnerClub;
  plan: TenantPlan;
  createdAt: Timestamp;
  active: boolean;
}

// ============================================================
// Trainer
// ============================================================

/**
 * @deprecated Użyj `Model.Staff` (publiczny), `Model.StaffPrivate`
 * (e-mail, telefon) i `Model.StaffSecret` (token Google).
 */
export interface TrainerProfile {
  id: string;
  tenantId: string;
  uid: string;
  name: string;
  role: string; // np. "Trener MMA"
  category: ServiceCategory;
  specializations: string[];
  achievements: string[]; // mistrzostwa, tytuly
  photoUrl?: string;
  bio?: string;
  phone: string;
  email: string;
  googleCalendarConnected: boolean;
  googleRefreshToken?: string; // encrypted, functions-only
  googleCalendarId?: string;
  active: boolean;
}

// ============================================================
// Service
// ============================================================

/** @deprecated Użyj `Model.Service`. */
export interface Service {
  id: string;
  tenantId: string;
  trainerId: string;
  name: string;
  category: ServiceCategory;
  durationMin: number;
  price: number; // grosze
  currency: Currency;
  description?: string;
  maxParticipants: number; // 1 = 1-on-1, >1 = group
  giftEligible: boolean;
  requiresPreauth: boolean; // Phase 2
  noShowFee?: number;
  active: boolean;
}

// ============================================================
// Availability
// ============================================================

/** @deprecated Użyj `Model.WeeklyAvailability`. */
export interface Availability {
  id: string; // `${trainerId}_${dow}`
  tenantId: string;
  trainerId: string;
  dayOfWeek: DayOfWeek;
  slots: TimeSlot[];
  active: boolean;
}

/** @deprecated Użyj `Model.AvailabilityException` i `Model.TimeBlock`. */
export interface AvailabilityException {
  id: string;
  tenantId: string;
  trainerId: string;
  date: string; // "2026-04-20"
  type: 'unavailable' | 'custom';
  customSlots?: TimeSlot[];
  reason?: string;
}

// ============================================================
// Booking
// ============================================================

/** @deprecated Zajęcia grupowe poza wersją minimalną. */
export interface BookingParticipant {
  clientId: string;
  name: string;
}

/** @deprecated Użyj `Model.Booking`. */
export interface Booking {
  id: string;
  tenantId: string;
  trainerId: string;
  trainerName: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  serviceId: string;
  serviceName: string;
  servicePrice: number;
  status: BookingStatus;
  startAt: Timestamp;
  endAt: Timestamp;
  durationMin: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentId?: string;
  packageId?: string;
  voucherId?: string;
  stripePaymentIntentId?: string;
  googleCalendarEventId?: string;
  locationType: LocationType;
  locationAddress?: string;
  notes?: string;
  trainerNotes?: string;
  reminder24hSentAt?: Timestamp;
  reminder2hSentAt?: Timestamp;
  participants?: BookingParticipant[];
  cancelledAt?: Timestamp;
  cancellationReason?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ============================================================
// Package
// ============================================================

/** @deprecated Pakiety uśpione (Icebox). Nie rozwijać. */
export interface Package {
  id: string;
  tenantId: string;
  clientId: string;
  trainerId: string;
  serviceId: string;
  totalSessions: number;
  usedSessions: number;
  rolloverAllowed: number;
  purchasedAt: Timestamp;
  expiresAt: Timestamp;
  price: number;
  paymentId?: string;
  status: PackageStatus;
}

// ============================================================
// Voucher
// ============================================================

/** @deprecated Vouchery uśpione (Icebox). Nie rozwijać. */
export interface Voucher {
  id: string;
  tenantId: string;
  code: string; // "MMAX7K2A9"
  serviceId?: string;
  amount?: number; // alternatywnie: voucher kwotowy
  buyerName: string;
  buyerEmail: string;
  recipientName: string;
  recipientEmail?: string;
  message?: string;
  occasion?: VoucherOccasion;
  status: VoucherStatus;
  paymentId?: string;
  stripePaymentIntentId?: string;
  redeemedBookingId?: string;
  redeemedAt?: Timestamp;
  expiresAt: Timestamp; // np. +12 miesiecy
  createdAt: Timestamp;
}

// ============================================================
// Client (CRM record per tenant)
// ============================================================

/** @deprecated Użyj `Model.Client`. */
export interface Client {
  id: string;
  tenantId: string;
  uid?: string;
  name: string;
  email: string;
  phone: string;
  totalBookings: number;
  completedBookings: number;
  noShowCount: number;
  tags: string[];
  notes?: string;
  createdAt: Timestamp;
}

// ============================================================
// Payment
// ============================================================

/** @deprecated Płatności Stripe uśpione (zasada twarda nr 8). Nie rozwijać. */
export interface Payment {
  id: string;
  tenantId: string;
  bookingId?: string;
  packageId?: string;
  voucherId?: string;
  clientId?: string;
  buyerEmail?: string;
  amount: number;
  platformFee: number;
  trainerAmount: number;
  currency: Currency;
  method: PaymentMethod;
  status: PaymentStatus;
  stripePaymentIntentId?: string;
  stripeChargeId?: string;
  stripeTransferId?: string;
  refundedAmount?: number;
  createdAt: Timestamp;
}

// ============================================================
// User role document
// ============================================================

/** @deprecated Role przechodzą do custom claims: `Model.StaffClaims`. */
export interface UserRoleDoc {
  uid: string;
  email: string;
  role: UserRole;
  tenantId?: string;
  trainerId?: string;
  createdAt: Timestamp;
}

// ============================================================
// Helpers / constants
// ============================================================

/** @deprecated Płatności uśpione (zasada twarda nr 8). */
export const DEFAULT_PLATFORM_FEE_PCT = 15;
/** @deprecated Pakiety uśpione (Icebox). */
export const DEFAULT_PACKAGE_EXPIRY_DAYS = 60;
/** @deprecated Pakiety uśpione (Icebox). */
export const DEFAULT_PACKAGE_ROLLOVER = 3;
/** @deprecated Vouchery uśpione (Icebox). */
export const DEFAULT_VOUCHER_EXPIRY_MONTHS = 12;
/** @deprecated Płatności uśpione; ceny w nowym modelu są w groszach PLN. */
export const DEFAULT_CURRENCY: Currency = 'PLN';
/** @deprecated Język salonu jest w `Model.Tenant.locale`. */
export const DEFAULT_LOCALE = 'pl';
