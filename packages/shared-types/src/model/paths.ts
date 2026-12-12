import type { DateString } from './common';

/**
 * Ścieżki Firestore nowego modelu — jedno miejsce prawdy dla aplikacji,
 * Functions, reguł i seeda. Czyste funkcje na napisach, bez SDK.
 */
export const paths = {
  tenant: (tid: string) => `tenants/${tid}`,

  categories: (tid: string) => `tenants/${tid}/categories`,
  category: (tid: string, cid: string) => `tenants/${tid}/categories/${cid}`,

  services: (tid: string) => `tenants/${tid}/services`,
  service: (tid: string, id: string) => `tenants/${tid}/services/${id}`,

  staffList: (tid: string) => `tenants/${tid}/staff`,
  staff: (tid: string, sid: string) => `tenants/${tid}/staff/${sid}`,
  staffPrivate: (tid: string, sid: string) =>
    `tenants/${tid}/staffPrivate/${sid}`,
  staffSecret: (tid: string, sid: string) =>
    `tenants/${tid}/staffSecrets/${sid}`,

  weeklyAvailability: (tid: string, sid: string) =>
    `tenants/${tid}/staff/${sid}/availability/weekly`,
  exceptions: (tid: string, sid: string) =>
    `tenants/${tid}/staff/${sid}/exceptions`,
  exception: (tid: string, sid: string, date: DateString) =>
    `tenants/${tid}/staff/${sid}/exceptions/${date}`,

  days: (tid: string, sid: string) => `tenants/${tid}/staff/${sid}/days`,
  day: (tid: string, sid: string, date: DateString) =>
    `tenants/${tid}/staff/${sid}/days/${date}`,

  bookings: (tid: string) => `tenants/${tid}/bookings`,
  booking: (tid: string, bid: string) => `tenants/${tid}/bookings/${bid}`,

  blocks: (tid: string) => `tenants/${tid}/blocks`,
  block: (tid: string, blockId: string) => `tenants/${tid}/blocks/${blockId}`,

  clients: (tid: string) => `tenants/${tid}/clients`,
  client: (tid: string, clientId: string) =>
    `tenants/${tid}/clients/${clientId}`,
} as const;
