# HANDOFF — stan dla nowej instancji (2026-12-12)

## Gdzie jesteśmy
Sprint 1 (F0, fundamenty) jest zamknięty, **F0 zamknięte warunkowo**, zaczyna się Sprint 2 (F1, rdzeń rezerwacji, do 2026-12-23). W repo są: narzędzia (ESLint, vitest), nowy model danych pod `tenants/{tid}/...`, reguły Firestore z rolami `owner`/`staff`, seed emulatora dla `atelier-nouve` i `milosz-mma`, frontend czytający nowy model oraz tor wdrażania funkcji (Node 24, bundlowanie esbuildem). Rezerwacja online jest **celowo wyłączona** — przeglądarka nie zapisuje rezerwacji, a funkcji `createBooking` jeszcze nie ma. Silnika terminów (`packages/booking-core`) jeszcze nie ma.

**W chmurze nic z tego nie działa poza funkcją `ping`:** hosting `bookingapp-dev` i `bookingapp-prod` serwuje aplikację z kwietnia, nowe reguły nie są wdrożone nigdzie, `npm run deploy:prod` jest celowo zablokowany do F4. Całość Sprintu 1 to 13 lokalnych commitów, niewypchniętych na `origin/main`.

## Co przeczytać, w tej kolejności
1. `CLAUDE.md` — zasady twarde 1–11 i tabela agentów
2. `docs/blueprint.md` — decyzje D1–D8, architektura, fazy, ryzyka
3. `docs/backlog.md` — Sprint 2 z kolejnością, równoległością i kryteriami; „Czeka na Michała"
4. `docs/model-uslug.md` — kształt usług, wariantów i segmentów, 20 pytań do salonu
5. `packages/shared-types/src/model/` — typy i ścieżki (`paths.ts`), komentarze opisują niezmienniki

## Jak uruchomić lokalnie z emulatorami
Wymagane: Node 24, Java 21, firebase-tools. Trzy terminale w katalogu repo:
```bash
npm install                 # aplikacja i packages/*
npm run functions:install   # functions jest poza workspaces, ma własny package-lock.json
npm run functions:build     # bundle esbuildem do functions/lib

npm run emulators           # terminal 1: Firestore 8080, Auth 9099, Functions 5001, panel emulatorów
npm run seed:emulator       # terminal 2: oba salony i konta testowe; pisze tylko do emulatorów
npm run dev:emulators       # terminal 3: Vite na porcie 5173 w trybie emulatorów
```
Strony: `http://localhost:5173/b/atelier-nouve` (wygląd domyślny) i `http://localhost:5173/b/milosz-mma` (motyw „cage"). Konta testowe personelu i ich hasła (tylko dla emulatora) są w `scripts/seed/seed-data.ts`: Kinga i Aga mają rolę `owner`, `personel.test@example.com` ma rolę `staff` bez `staffId`.

Bramki przed każdym commitem kodu: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:rules` (uruchamia własny emulator Firestore — nie puszczać, gdy działa `npm run emulators` na porcie 8080), `npm run build`.

## Następny krok
1. Sprawdź `git status` i `git log` — w toku jest poprawka reguł (osoba nie może zmienić własnego `active` ani `order`); odbierz ją według kryterium z backlogu. Dokumenty z 2026-12-12 (`docs/backlog.md`, `docs/HANDOFF.md`, `docs/blueprint.md`) mogą być niescommitowane.
2. Zleć równolegle: zadanie 2 (Backend, `booking-core` część A — zaczyna od małego commita ze szkieletem pakietu), zadanie 1 (drugi Backend, aktualizacja `firebase-functions` i `firebase-admin`, po commicie szkieletu) i zadanie 7 kroki 1–3 (Frontend).
3. Potem: zadanie 3 → zadanie 4 (`createBooking`, pierwszy commit to typy żądania i odpowiedzi w `shared-types`) → zadania 5 i 6 równolegle. Frontend dołącza krok terminu po zadaniu 3, wysyłkę po kontrakcie z zadania 4, odwołanie i zmianę po zadaniu 5.
4. Przed zadaniem 8: Code Reviewer na zadaniach 2–6 oraz na `b80c706` i `b7f2218` (PM nie ma werdyktu z ponownego przeglądu tych commitów).
5. Zadanie 8 (wdrożenie na dev) tylko po trzech zgodach Michała: wdrożenie na dev, Secret Manager, App Check.

## Stan zweryfikowany 2026-12-12 (komendy w Dzienniku backlogu)
- `git status -sb` → `main...origin/main [ahead 13]`, drzewo robocze czyste (przed edycją dokumentów).
- `npm run lint` kod 0, `npm run typecheck` kod 0 (obejmuje też `functions`, `tests/rules`, `scripts/seed`), `npm test` → 47 testów, kod 0. `npm run test:rules` → 249 testów według sesji głównej (PM nie powtarzał).
- `curl -X POST https://europe-central2-bookingapp-dev.cloudfunctions.net/ping` → 200, `runtime v24.22.1`, wartość z `shared-types` w odpowiedzi. To jedyna wdrożona funkcja: publiczna, bez App Check, bez sekretów, najwyżej 2 instancje. Na prod żadnej.
- Functions: runtime `nodejs24`, `firebase-functions` 6.6.0 i `firebase-admin` 12.7.0 (aktualizacja to zadanie 1 Sprintu 2), bundlowanie przez `functions/build.mjs`, `predeploy` robi typecheck i build.
- Plan Blaze: włączony na `bookingapp-dev` (konto `01D17A-035BE9-7F17ED`), brak na `bookingapp-prod`. Alert budżetowy nieustawiony. API Secret Manager na dev wyłączone.
- `firestore.indexes.json` opisuje stary model (kolekcje `trainers`, pole `trainerId`) — do przepisania przed jakimkolwiek wdrożeniem reguł i indeksów.

## Czego nie wiemy
- Czy funkcja callable odpowiada przy wywołaniu z prawdziwej przeglądarki wobec chmury (sprawdzone: `curl` wobec chmury oraz SDK w Node wobec emulatora).
- Czy wdrożenie z sekretem z Secret Manager przechodzi (API niewłączone, czeka na zgodę Michała). Od tego zależy wdrożenie `createBooking` — identyfikator klientki ma być liczony z kluczem z Secret Managera.
- Ile zmian wymusi aktualizacja `firebase-functions` i `firebase-admin`.
- Które z około 40 podatności z `npm audit` dotyczą kodu wdrażanego.
- Czy wyzwalacze Firestore v2 działają w `europe-central2` (potrzebne dopiero przed F4).
- Czasy i ceny usług, progi długości włosów, sobota, wyprzedzenie i termin odwołania, co klientka może zarezerwować sama — w seedzie wartości tymczasowe (`DEFAULT_BOOKING_LIMITS`: wyprzedzenie 120 min, horyzont 60 dni, odwołanie do 24 h, 3 aktywne rezerwacje na numer). Michał wysyła pytania do Kingi i Agi sam; odpowiedzi jeszcze nie ma.
- Czy strona rezerwacji zmieści się w Lighthouse mobile ≥ 90 — paczka `index` ma 616 kB (192 kB gzip).

## Uwagi
- **Nie wdrażać samych reguł ani pełnego `firebase deploy` na żaden projekt** bez nowej aplikacji i danych — nowe reguły odcinają aplikację z kwietnia. `deploy:dev` nie jest zablokowany skryptem, więc pilnuje tego człowiek: wdrożenie na dev to zadanie 8 i decyzja Michała. Pojedynczą funkcję wdraża się przez `firebase deploy --only functions:<nazwa> --project bookingapp-dev`.
- Skrypt seed pisze wyłącznie do emulatorów (sprawdza adresy pętli zwrotnej). Ładowanie danych na dev wymaga osobnej, jawnie potwierdzanej komendy — do napisania w zadaniu 8, nie przez obejście blokady.
- Seed liczy dziś identyfikator klientki jako SHA-256 z telefonu bez klucza — do zmiany na HMAC z `tid` i telefonu w zadaniu 4 (W4). W repo nie ma i nie może być realnych danych klientek.
- Sekrety deklarujemy w module ładowanym tylko przez funkcję, która ich używa; ciężkie pakiety ładujemy leniwie (wszystkie funkcje są w jednym pliku bundla).
- Stare funkcje z kwietnia (`createCheckoutSession`, `stripeWebhook`, `googleCalendarAuthStart`, `googleCalendarCallback`, `onBookingChange`) są wyłączone z eksportu; **`functions/src/calendar/auth.ts` nie wolno włączyć w obecnej postaci** (adres przekierowania na sztywno, uprawnienia po `uid` z parametru zapytania).
- Uśpiony kod Stripe, voucherów i pakietów zostaje na starych typach (`legacy.ts`, `src/themes/cage/dormant/`) — zasada twarda 8.
- Komentarz przy `StaffPrivate` w `packages/shared-types/src/model/staff.ts` mówi „czyta wyłącznie personel własnego salonu", a reguły po `b80c706` pozwalają tylko roli `owner` i samej osobie — komentarz do poprawienia przy najbliższej zmianie typów.
- Salon `milosz-mma` nie ma danych produkcyjnych. Trening grupowy (12 osób na termin) nie mieści się w modelu — Icebox.
- W repo bywa więcej niż jedna sesja naraz — przed edycją `docs/` sprawdź `git log` i przeczytaj plik ponownie. `docs/PLAN.md` i `docs/STATE.md` są historyczne.
