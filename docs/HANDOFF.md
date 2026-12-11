# HANDOFF — stan dla nowej instancji (2026-12-11, wieczór)

## Gdzie jesteśmy
Repo zostało przestawione z „MVP dla trenera MMA" na „produkt rezerwacji dla salonów beauty", z Atelier Nouvé (Krosno) jako pierwszym salonem. Trwa Sprint 1 (F0, do 2026-12-19). **Test go/no-go ma wynik GO w podstawowym zakresie:** funkcja callable v2 `ping` działa na `bookingapp-dev` w `europe-central2` na nodejs22 (commit `72392d9`), plan Blaze na dev jest włączony. Zrobione: zadanie 2 (przegląd modelu usług, `docs/model-uslug.md`), zadania 3 i 4 w zmniejszonym zakresie. W toku: zadanie 1 (ESLint i vitest, Frontend Engineer) i zadanie 5 (typy, Backend Engineer, tylko `packages/shared-types/src/`). Czekają: 6, 7, 8 (na typy) i 9 (docelowy tor wdrażania funkcji). Poza `functions/` kod aplikacji jest nadal w stanie z 2026-04-14.

## Co przeczytać, w tej kolejności
1. `CLAUDE.md` — zasady twarde 1–11 i tabela agentów
2. `docs/blueprint.md` — decyzje D1–D7, architektura, fazy F0–F4, ryzyka
3. `docs/backlog.md` — Sprint 1 (F0) z kolejnością, zależnościami i kryteriami
4. `docs/model-uslug.md` — kształt usług, wariantów i segmentów, 22 usługi do seeda, pytania do salonu

## Następny krok
1. Sprawdź `git status` i `git log` — zadania 1 i 5 mogły się skończyć albo zostać w drzewie roboczym bez commita. Odbierz je według kryteriów z backlogu (raport z komendami; bez raportu status „w toku").
2. Po zadaniu 5: zleć równolegle zadania 6 (reguły i testy reguł) i 7 (seed), potem 8 (Frontend, odczyt z nowych ścieżek).
3. Po zadaniach 1 i 5: zleć zadanie 9 (nodejs24, bundlowanie esbuildem, przypięte wersje, `ping` w emulatorze i z przeglądarki). **F0 zamyka dopiero dowód z zadania 9**, nie sam `ping` z zadania 4 — bez niego nie wiemy, czy `booking-core` da się wdrożyć razem z funkcjami.
4. Przed zamknięciem sprintu: Code Reviewer na zadaniach 5–9, werdykt bez BLOKUJĄCYCH.
5. Pierwsze zadanie F1 to aktualizacja `firebase-functions` i `firebase-admin`, dopiero potem nowe funkcje.

## Stan zweryfikowany 2026-12-11 (komendy w Dzienniku backlogu)
- Plan Blaze: **włączony na `bookingapp-dev`** (konto `01D17A-035BE9-7F17ED`), **brak na `bookingapp-prod`**. Alert budżetowy nieustawiony. API Secret Manager na dev wyłączone.
- Funkcje: na dev wdrożona jedna — `ping` (publiczna, bez App Check, bez sekretów, najwyżej 2 instancje); `curl -X POST https://europe-central2-bookingapp-dev.cloudfunctions.net/ping` → 200. Na prod żadnej. Polityka czyszczenia obrazów w Artifact Registry: 1 dzień.
- Stare funkcje z kwietnia (`createCheckoutSession`, `stripeWebhook`, `googleCalendarAuthStart`, `googleCalendarCallback`, `onBookingChange`) są wyłączone z eksportu w `functions/src/index.ts`; pliki źródłowe nietknięte i nadal kompilowane przez `tsc`.
- Functions: runtime `nodejs22`, `firebase-functions` 6.6.0, `firebase-admin` 12.7.0 (niezaktualizowane); `functions/package.json` nie ma już zależności od `@bookingapp/shared-types`; brak `functions/package-lock.json`. Lokalnie Node 24, firebase-tools 15.5.1, Java 21.
- ESLint i vitest: w trakcie (zadanie 1) — stan sprawdzić komendami, nie zakładać.
- Dane i kod aplikacji nadal na kolekcjach głównych (`trainers`, `services`, `availability`, `bookings`, `roles`…), nie pod `tenants/{tid}/...`. Hosting dev i prod: wersja z kwietnia.
- `main` jest 4 commity przed `origin/main` (niewypchnięte).

## Co wiemy o salonie
`docs/salon-atelier-nouve.md`: usługi obu osób, teksty, adres, opis wyglądu z ulotki, godziny 9:00–18:00. `docs/model-uslug.md`: rozbicie na 22 usługi z tymczasowymi czasami (ceny puste), decyzje o wariantach i segmentach, 20 pytań do Kingi i Agi. Import z Booksy jest odłożony na po starcie (D5). Domeny jeszcze nie ma — kupujemy sami (D6). Jedna myjka i jedno miejsce konsultacji, bez blokady zasobów w v1 (D7).

## Czego nie wiemy
- Czy kod pakietów workspace (`shared-types`, przyszły `booking-core`) da się dostarczyć do Cloud Build — zależność `"*"` nie działa; rekomendowany mechanizm (esbuild) jest niesprawdzony. To największa niewiadoma przed F1.
- Czy `nodejs24` wdraża się z obecnym `firebase-tools` 15.5.1 i `firebase-functions` 6.6.0.
- Czy deploy z sekretem z Secret Manager przechodzi (API niewłączone, czeka na zgodę Michała).
- Czy `ping` odpowiada w emulatorze i przy wywołaniu z przeglądarki przez SDK (sprawdzony tylko `curl` na wdrożonej funkcji).
- Czy wyzwalacze Firestore v2 działają w `europe-central2`.
- Które z 45 podatności z `npm install` (4 krytyczne, 16 wysokich) dotyczą kodu, który trafi na produkcję.
- Ile zmian wymusi aktualizacja `firebase-functions` i `firebase-admin` (zmiany łamiące; `tsc` kompiluje też uśpiony kod Stripe, którego nie przepisujemy).
- Czasy i ceny usług, progi długości włosów, dni pracy (przyjęto pon.–pt.), zasady rezerwacji koloryzacji przez nowe klientki — w seedzie wartości tymczasowe, oznaczone; pytania w `docs/model-uslug.md`, podział na pilne i późniejsze w backlogu („Czeka na Michała").
- Jakie materiały graficzne salon ma poza ulotką.

## Uwagi
- **`functions/src/calendar/auth.ts` nie wolno włączyć w obecnej postaci:** adres przekierowania na sztywno i uprawnienia sprawdzane po `uid` z parametru zapytania bez weryfikacji tożsamości. Do zastąpienia, jeśli integracja z Google Calendar wróci do zakresu.
- Sekrety deklarujemy w module ładowanym tylko przez funkcję, która ich używa — wspólny `functions/src/config.ts` z pięcioma sekretami wymuszał je przy deployu każdej funkcji. `googleapis` ładować leniwie (pierwszy deploy padł na limicie 10 s analizy kodu).
- Blueprint (punkt 9 decyzji) mówi „Node 22 dla Functions"; zadanie 9 przechodzi na `nodejs24` — blueprint do poprawienia po decyzji Michała.
- `docs/model-uslug.md` jest nieśledzony przez git; zmiany w `docs/backlog.md` i `docs/HANDOFF.md` z 2026-12-11 też nie są scommitowane.
- `scripts/seed-availability.mjs` jest nieśledzony przez git (pozostałość z kwietnia, bez sekretów). Decyzja PM: nie commitować; zadanie 7 zastępuje wszystkie trzy stare skrypty seed jednym nowym i je usuwa.
- Uśpiony kod Stripe, voucherów i pakietów zostaje na starych typach i ścieżkach (zasada twarda 8).
- Po zadaniu 8 rezerwacja na stronie MMA jest celowo wyłączona do czasu `createBooking` w F1 (przeglądarka nie może pisać do rezerwacji).
- Salon `milosz-mma` nie ma danych produkcyjnych; migracja na nowe ścieżki nie wymaga zachowania danych.
- W repo pracuje równolegle więcej niż jedna sesja (commity `9041c94` i `97662d7` pochodzą z innej sesji Michała) — przed edycją `docs/` sprawdź `git log` i przeczytaj plik ponownie.
