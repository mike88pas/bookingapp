// Odczyt danych salonu z nowego modelu (`tenants/{tid}/...`).
// Ścieżki wyłącznie z `Model.paths`. Ten moduł NICZEGO nie zapisuje —
// rezerwacje, blokady i dokumenty dni pisze tylko serwer (zasada twarda 1).
//
// Zapytań `collectionGroup` nie używamy (zamknięte regułami). Filtrowanie po
// `active` i sortowanie po `order` robimy w przeglądarce: kolekcje salonu są
// małe, a dzięki temu nie potrzeba indeksów złożonych.
//
// Grafiki, wyjątki i dokumenty dni czytamy ZAWSZE z serwera
// (`getDocFromServer` / `getDocsFromServer`). Zwykłe `getDocs` bez połączenia
// zwraca po cichu pusty wynik z pamięci podręcznej — a „brak dokumentu dnia"
// znaczy u nas „dzień bez zajętości", więc klientka zobaczyłaby zajęte godziny
// jako wolne. Bez sieci te odczyty mają się nie udać (ekran pokaże błąd
// z „Spróbuj ponownie").
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import { Model } from '@bookingapp/shared-types';

const { paths } = Model;

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;

/** Salon po segmencie adresu `/b/:slug`. `null`, gdy nie ma go albo jest wyłączony. */
export async function fetchTenantBySlug(
  db: Firestore,
  slug: string
): Promise<Model.Tenant | null> {
  const snap = await getDocs(
    query(collection(db, 'tenants'), where('slug', '==', slug), limit(1))
  );
  if (snap.empty) return null;
  const tenant = { ...snap.docs[0].data(), id: snap.docs[0].id } as Model.Tenant;
  return tenant.active ? tenant : null;
}

/** Salon po id (panel personelu zna je z custom claims). */
export async function fetchTenantById(
  db: Firestore,
  tid: string
): Promise<Model.Tenant | null> {
  const snap = await getDoc(doc(db, paths.tenant(tid)));
  return snap.exists() ? ({ ...snap.data(), id: snap.id } as Model.Tenant) : null;
}

/** Wszystkie aktywne osoby salonu w kolejności `order`. */
export async function fetchStaff(db: Firestore, tid: string): Promise<Model.Staff[]> {
  const snap = await getDocs(collection(db, paths.staffList(tid)));
  return snap.docs
    .map((d) => ({ ...d.data(), id: d.id }) as Model.Staff)
    .filter((s) => s.active)
    .sort(byOrder);
}

/** Aktywne kategorie w kolejności `order`. */
export async function fetchCategories(
  db: Firestore,
  tid: string
): Promise<Model.ServiceCategory[]> {
  const snap = await getDocs(collection(db, paths.categories(tid)));
  return snap.docs
    .map((d) => ({ ...d.data(), id: d.id }) as Model.ServiceCategory)
    .filter((c) => c.active)
    .sort(byOrder);
}

/** Aktywne usługi. Pola-listy uzupełniamy, bo dokument mógł powstać w edytorze bez nich. */
export async function fetchServices(
  db: Firestore,
  tid: string
): Promise<Model.Service[]> {
  const snap = await getDocs(collection(db, paths.services(tid)));
  return snap.docs
    .map((d) => {
      const data = d.data() as Partial<Model.Service>;
      return {
        ...data,
        id: d.id,
        description: data.description ?? '',
        staffIds: Array.isArray(data.staffIds) ? data.staffIds : [],
        variants: Array.isArray(data.variants) ? data.variants : [],
      } as Model.Service;
    })
    .filter((s) => s.active)
    .sort(byOrder);
}

/** Tygodniowe godziny pracy osoby (jeden dokument). `null` = godzin jeszcze nie ustawiono. */
export async function fetchWeeklyAvailability(
  db: Firestore,
  tid: string,
  sid: string
): Promise<Model.WeeklyAvailability | null> {
  const snap = await getDocFromServer(doc(db, paths.weeklyAvailability(tid, sid)));
  return snap.exists() ? (snap.data() as Model.WeeklyAvailability) : null;
}

/** Wyjątki od godzin tygodniowych od wskazanego dnia (włącznie), rosnąco po dacie. */
export async function fetchExceptions(
  db: Firestore,
  tid: string,
  sid: string,
  fromDate: Model.DateString
): Promise<Model.AvailabilityException[]> {
  const snap = await getDocsFromServer(
    query(collection(db, paths.exceptions(tid, sid)), where('date', '>=', fromDate))
  );
  return snap.docs
    .map((d) => d.data() as Model.AvailabilityException)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Dokumenty dni (indeks zajętości, bez danych osobowych) z zakresu dat
 * `[fromDate, toDate]`. Brak dokumentu dla daty = dzień bez zajętości —
 * wywołujący NIE może traktować braku jako błędu.
 *
 * Wejście dla silnika terminów z `packages/booking-core` (krok terminu:
 * `lib/slotData`, `lib/slotCalendar`).
 */
export async function fetchDayIndexes(
  db: Firestore,
  tid: string,
  sid: string,
  fromDate: Model.DateString,
  toDate: Model.DateString
): Promise<Map<Model.DateString, Model.DayIndex>> {
  const snap = await getDocsFromServer(
    query(
      collection(db, paths.days(tid, sid)),
      where('date', '>=', fromDate),
      where('date', '<=', toDate)
    )
  );
  const out = new Map<Model.DateString, Model.DayIndex>();
  for (const d of snap.docs) out.set(d.id, d.data() as Model.DayIndex);
  return out;
}
