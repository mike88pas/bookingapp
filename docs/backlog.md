# Backlog — bookingapp (salony beauty, pierwszy salon Atelier Nouvé)

## Stan projektu (2026-12-11, wieczór)
**Test go/no-go ma wynik GO w podstawowym zakresie:** funkcja callable v2 `ping` działa na `bookingapp-dev` w `europe-central2` (runtime nodejs22, commit `72392d9`, `curl` → 200). Plan Blaze na dev jest włączony; `bookingapp-prod` nadal bez rozliczeń (potrzebne przed F4). Zrobione są zadania 2, 3 i 4 (3 i 4 w zmniejszonym zakresie — reszta przeniesiona do zadania 9 i do F1), w toku zadania 1 (ESLint i vitest) oraz 5 (typy). **Nie jest jeszcze sprawdzone to, od czego zależy F1:** dostarczenie pakietów workspace (`shared-types`, przyszły `booking-core`) do Cloud Build, wdrożenie z sekretem, wywołanie w emulatorze i z przeglądarki — to zakres zadania 9. `main` jest 4 commity przed `origin/main` (niewypchnięte).

## Sprint 1 (2026-12-11 → 2026-12-19) — cel: bezpieczna podstawa pod rezerwacje dla wielu osób (F0)

Kolejność wiążąca; zależności w nawiasach. Otwartych zadań: 6 (1, 5, 6, 7, 8, 9).

- [ ] **1.** [S][Frontend] Konfiguracja ESLint (flat config) + vitest w aplikacji, `functions` i `packages/shared-types`; skrypty `lint`, `typecheck`, `test` w głównym `package.json` — `npm run lint`, `npm run typecheck` i `npm test` kończą się kodem 0 (jeden test dymny wystarczy); zastane błędy lint naprawione albo wyciszone jawną listą w raporcie, bez zmian zachowania. (bez zależności) **W toku od 2026-12-11.**
- [x] **2.** [S][Stylistka QA] Przegląd modelu usług przed napisaniem typów — **zrobione 2026-12-11**, raport w `docs/model-uslug.md` (decyzje do typów, pola wymagane i zbędne, 22 usługi z tymczasowymi czasami, ceny `null`, 20 pytań do Kingi i Agi). Cztery blokery kształtu typów przyjęte jako założenia zadania 5. Plik jest jeszcze nieśledzony przez git — do scommitowania razem z dokumentami.
- [x] **3.** [M][Backend] Runtime Functions na Node 22 + próbna funkcja callable `ping` — **zrobione 2026-12-11 w zmniejszonym zakresie**, commit `72392d9` (`firebase.json` → `nodejs22`, `functions/package.json` engines 22, `functions/src/ping.ts`). Niezrobione i przeniesione: wywołanie `ping` w emulatorze → zadanie 9; aktualizacja `firebase-functions` 6.6.0 i `firebase-admin` 12.7.0 (zmiany łamiące) → pierwsze zadanie F1.
- [x] **4.** [S][Backend] Test go/no-go — **GO 2026-12-11** dla pytania podstawowego (funkcja callable v2 w `europe-central2` wdraża się i odpowiada): `curl -X POST https://europe-central2-bookingapp-dev.cloudfunctions.net/ping` → 200, `{"result":{"ok":true,...}}`. Niezrobione i przeniesione do zadania 9: druga próba z testowym sekretem (API Secret Manager nie jest włączone na dev).
- [ ] **5.** [L][Backend] Nowe typy w `packages/shared-types` (zmiany wyłącznie w `packages/shared-types/src/`), według `docs/model-uslug.md`: `Staff` zamiast `TrainerProfile` (dane publiczne osobno od prywatnych: e-mail logowania, telefon, token Google), `Service` z `staffIds`/`bookingMode`/kategorią salonu i `variants[]`, w których żyją `segments[]`, `priceGr: number | null` i `priceType`; `Tenant` z `paymentMode`/`theme`/`domains`/limitami; `DayIndex` (`busy[{startMin,endMin,kind: 'work'|'processing'|'block',ref}]`); `Client` z osobnym polem `allergyNotes`; `Booking` z kopią usługi, wariantu, segmentów i ceny; typy bez zależności od `firebase/firestore` klienta; typy Stripe, voucherów i pakietów zostają jako zastane, oznaczone `@deprecated` — typecheck całego repo zielony, lint zielony. (po 2; lint po 1) **W toku od 2026-12-11.**
- [ ] **6.** [L][Backend] `firestore.rules` oparte na ścieżce `tenants/{tid}/...` i custom claims (`tenantId`, `role`) + testy reguł w emulatorze (`@firebase/rules-unit-testing`, skrypt `npm run test:rules`) — testy dowodzą: anonim czyta salon, publiczny dokument personelu, usługi i dokumenty dni; anonim nie czyta rezerwacji, klientek ani prywatnych danych personelu; nikt z przeglądarki nie pisze do rezerwacji ani do dokumentów dni; personel salonu A nie czyta ani nie pisze w salonie B; personel tworzy i edytuje usługę oraz dostępność we własnym salonie. Reguły NIE są wdrażane w tym sprincie. (po 5)
- [ ] **7.** [M][Backend] Jeden skrypt seed dla emulatora: salon `milosz-mma` na nowych ścieżkach + salon `atelier-nouve` z 22 usługami z tabeli w `docs/model-uslug.md` (Kinga, Aga; czasy tymczasowe i tak oznaczone, `priceGr: null`; godziny 9:00–18:00 pon.–pt.; bez numerów telefonów i realnych danych), konta testowe personelu z custom claims; zastępuje `scripts/seed-milosz.ts`, `scripts/seed-availability-rest.mjs` i nieśledzony `scripts/seed-availability.mjs` (wszystkie trzy do usunięcia) — `npm run seed:emulator` kończy się kodem 0, dokumenty widoczne w emulatorze pod `tenants/{tid}/...`. (po 5; równolegle z 6)
- [ ] **8.** [M][Frontend] Odczyt na nowych ścieżkach: `TenantContext`, `useAvailability`, `useBookings`, `AvailabilityManager`, `AuthContext` (rola z custom claims zamiast dokumentu `roles/{uid}`); usunięcie zapisu rezerwacji i pakietów prosto z przeglądarki (`src/lib/booking.ts`, `PackagePicker`) — do F1 formularz kończy się czytelnym komunikatem „rezerwacja chwilowo niedostępna" — strona `/b/milosz-mma` renderuje się z emulatora z usługami i godzinami (zrzut ekranu 375 px w raporcie), lint, typecheck i testy zielone, w `src/` nie ma zapisu do rezerwacji. (po 5 i 7; testy reguł z 6 muszą przechodzić razem z tą zmianą)
- [ ] **9.** [M][Backend] **Docelowy tor wdrażania funkcji** (nowe 2026-12-11, wynik ustaleń z zadań 3–4): (a) runtime `nodejs24` (`nodejs22` jest przestarzały od 2027-04-30); (b) bundlowanie funkcji esbuildem, tak żeby kod z pakietów workspace trafiał do Cloud Build — `ping` importuje **wartość wykonywaną** (nie sam typ) z `@bookingapp/shared-types`; (c) przypięte wersje zależności `functions` w Cloud Build (własny `package-lock.json` albo równoważny mechanizm wynikający z bundla); (d) `ping` wywołany w emulatorze i z przeglądarki przez SDK (`httpsCallable`); (e) druga próba wdrożenia z jednym testowym sekretem z Secret Manager, zadeklarowanym w module ładowanym tylko przez funkcję, która go używa — **tylko po zgodzie Michała na włączenie API Secret Manager na dev**; bez zgody do końca sprintu punkt (e) przechodzi na „przed F4" i nie blokuje F1. Kryterium: `firebase deploy --only functions:ping --project bookingapp-dev` przechodzi, `curl` → 200 z `runtime` zaczynającym się od `v24` i z wartością pochodzącą z `shared-types`; komendy i wyniki w Dzienniku. Jeśli `nodejs24` nie wdraża się z obecnym `firebase-tools` — zostajemy na 22, zgłoszenie, bez obchodzenia. Stare funkcje z kwietnia zostają wyłączone. (po 1 — oba zadania zmieniają `package.json` i `package-lock.json`; po 5 — żeby nie edytować `shared-types` równolegle; niezależne od 6–8)

**Bramka zamknięcia sprintu (nie zadanie):** Code Reviewer przegląda typy, reguły, testy reguł, seed i tor wdrażania (zadania 5–9) — werdykt bez BLOKUJĄCYCH; dopiero potem commit zamykający. **F0 jest zamknięte, gdy zadanie 9 (punkty a–d) ma dowód w Dzienniku** — sam `ping` na nodejs22 bez pakietów workspace nie dowodzi, że silnik terminów z `booking-core` da się wdrożyć.

## Czeka na Michała

### Do decyzji w tym sprincie (nie blokują zadań 1, 5–8)
- (2026-12-11) **Alert budżetowy na koncie rozliczeniowym `01D17A-035BE9-7F17ED`** — Blaze na dev jest włączony, alertu nie ma, a `ping` jest publiczny (ograniczony do 2 instancji). Do ustawienia przez Michała w konsoli albo na jego zlecenie.
- (2026-12-11) **Zgoda na włączenie API Secret Manager na `bookingapp-dev`** — potrzebna do punktu (e) zadania 9 (próba wdrożenia z sekretem). Koszt przy jednym testowym sekrecie powinien mieścić się w darmowym limicie Google — do potwierdzenia w cenniku przed włączeniem.
- (2026-12-11) **Zmiana w blueprincie: Node 24 zamiast Node 22** — punkt 9 decyzji w `docs/blueprint.md` mówi „Node 22 dla Functions"; rekomendacja inżyniera i PM to `nodejs24` (wsparcie do 2028-04-30 zamiast 2027-04-30). PM nie edytuje blueprintu bez decyzji.
- (2026-12-11) Decyzja: czy wypchnąć lokalne commity (`7bc1ba7`, `9041c94`, `97662d7`, `72392d9`) na `origin/main` — nie blokuje pracy, ale GitHub nie ma seedu ani próbnej funkcji.

### Pytania do Kingi i Agi — `docs/model-uslug.md`, sekcja „Pytania do Kingi i Agi" (20 pytań)
Start F1 nie czeka na odpowiedzi (silnik i seed pracują na wartościach tymczasowych), ale flow klientki z F1 nie przejdzie odbioru Stylistki QA bez nich.
- (2026-12-11) **Najpierw — zmieniają logikę, nie tylko dane (przed startem F1):** 3 (progi długości włosów), 5 (druga klientka w czasie działania farby), 7 i 10 (co klientka rezerwuje sama, a co po konsultacji), 17 (czas między klientkami, stała przerwa), 18 (sobota, godziny obu osób), 19 (minimalne wyprzedzenie, termin odwołania).
- (2026-12-11) **Przed odbiorem flow klientki w F1:** 1 (podział Kinga / Aga), 2 (pełna lista usług z czasami i cenami), 4 (czasy nakładania, działania, wykończenia), 6 (co zawiera cena koloryzacji), 8 (konsultacje: płatne, ile trwają), 9 (strzyżenie męskie i dziecięce, modelowanie, upięcia, keratyna), 11 (próba uczuleniowa przed pierwszą koloryzacją), 12 i 14 (czas analiz i czas na opracowanie materiałów), 15 (zakres stylizacji i kapsuł).
- (2026-12-11) **Mogą poczekać:** 16 (etapy metamorfozy — usługa „na zapytanie") — przed F2; 20 (treść przypomnienia) — przed F4; 13 (światło dzienne przy analizie) — dotyczy pozycji z Icebox.

### Sprawy z długim terminem — zacząć teraz, nie blokują sprintu
- (2026-12-11) Zakup domeny — kupujemy i konfigurujemy sami (D6); `ateliernouve.pl`, `atelier-nouve.pl` i `ateliernouve.com` nie mają wpisów DNS (2026-12-11), więc są prawdopodobnie wolne; rekomendacja: `ateliernouve.pl`, potwierdzić u rejestratora. Potrzebna do DNS dla Resend i do `rezerwacja.<domena>`.
- (2026-12-11) Konto SMSAPI.pl i rejestracja nazwy nadawcy (koszt SMS po stronie salonu)

### Mogą poczekać (potrzebne przed wskazaną fazą)
- (2026-12-11) Oryginalne pliki graficzne: logo, zdjęcia, nazwy fontów z Canvy (na start wystarcza ulotka) — przed F3
- (2026-12-11) Model rozliczenia z salonem — przed F4
- (2026-12-11) Plan Blaze na `bookingapp-prod` — przed F4
- (2026-12-11) Umowa powierzenia danych z salonem, w tym podstawa prawna i zgoda dla notatek o alergiach (dane o zdrowiu wpisywane przez personel) — przed F2 (karta klientki)

Ustalone 2026-12-11: import z Booksy odłożony na po starcie (D5; eksport i umowa powierzenia danych wtedy); jedna myjka i jedno miejsce konsultacji — bez blokady zasobów w v1 (D7). Załatwione 2026-12-11: plan Blaze na `bookingapp-dev` (Michał zlecił podpięcie konta rozliczeniowego).

## Następne w kolejce

### F0 — domknięcie
- [M][Backend + Site QA] Wdrożenie nowych reguł i seeda na `bookingapp-dev` + weryfikacja strony MMA na dev (curl 200, Site QA) — jeśli nie zmieści się w sprincie 1

### F1 — wejście (przed napisaniem pierwszej nowej funkcji)
- [M][Backend] **Pierwsze zadanie F1:** aktualizacja `firebase-functions` (z 6.6.0) i `firebase-admin` (z 12.7.0) do bieżących wersji głównych — po zadaniu 9, osobno od zmiany runtime i bundlowania, żeby nieudany deploy miał jedną przyczynę; przy okazji decyzja, co z plikami starych funkcji, które `tsc` nadal kompiluje (wyłączyć z kompilacji albo usunąć; kodu Stripe nie przepisujemy — zasada twarda 8). Kryterium: build zielony, ponowny deploy `ping` na dev, `curl` → 200.
- [S][Backend + Code Reviewer] Przegląd 45 podatności z `npm install` (4 krytyczne, 16 wysokich) — po aktualizacji bibliotek (wynik się zmieni); lista: które dotyczą kodu działającego na produkcji, które tylko narzędzi i uśpionych zależności (`googleapis`, `stripe`), co aktualizujemy. Kryterium: zero krytycznych i wysokich w zależnościach wdrażanych funkcji i aplikacji albo jawne uzasadnienie każdej pozostawionej. Przed pierwszym wdrożeniem funkcji, która dotyka danych klientek.
- [S][Backend] Sprawdzenie wyzwalaczy Firestore v2 w `europe-central2` (próbny trigger na dev) — przed zaprojektowaniem czegokolwiek na wyzwalaczach (powiadomienia, `onBookingChange`); przy niepowodzeniu zgłoszenie i plan bez wyzwalaczy.
- [S][Claude] Decyzja o `ping`: rekomendacja — zostaje jako test dymny po każdym deployu (nie zwraca danych, 2 instancje), obejmujemy go App Check razem z resztą funkcji w F1.

### F1 — rdzeń
- `packages/booking-core`, funkcje `createBooking` / `cancelBooking` / `rescheduleBooking`, flow klientki, test 20 równoczesnych rezerwacji, App Check
- Zasada dla nowych funkcji: sekret deklarowany w module ładowanym tylko przez funkcję, która go używa (wspólny `config.ts` z pięcioma sekretami wymuszał je przy każdym deployu); ciężkie biblioteki (`googleapis`) ładowane leniwie — pierwszy deploy padł na limicie 10 s analizy kodu
- Stare funkcje z kwietnia (`createCheckoutSession`, `stripeWebhook`, `googleCalendarAuthStart`, `googleCalendarCallback`, `onBookingChange`) są wyłączone z eksportu w `functions/src/index.ts`, pliki nietknięte. `onBookingChange` do napisania na nowych ścieżkach (dziś czyta kolekcje główne `bookings`, `trainers`, `roles`). **`calendar/auth.ts` nie wolno włączyć w obecnej postaci:** adres przekierowania na sztywno i uprawnienia sprawdzane po `uid` z parametru zapytania bez weryfikacji tożsamości — do zastąpienia, jeśli integracja z Google Calendar wróci do zakresu (decyzja Michała)

### Dalej
- F2: agenda dzień / 3 dni, ręczna rezerwacja (koliduje tylko z segmentami `work`, ostrzeżenie przy wyjściu poza przerwę), blokady, karta klientki, edytor usług, PWA + push; zmiana wariantu i wydłużenie trwającej wizyty; receptury koloru jako podkolekcja przy klientce
- F3: motyw „nouve", `sites/nouve` (Astro), multi-site hosting; przeniesienie komponentów MMA do `src/themes/cage/`
- F4: SMSAPI, skan przypomnień, e-maile z brandingiem salonu, uruchomienie na domenie; próba wdrożenia z sekretem, jeśli nie weszła w zadaniu 9
- Po starcie: import z Booksy (eksport + umowa powierzenia danych) i przełączenie linków

## Icebox (poza bieżącą fazą — nie ruszać)
- Zadatki i płatności online (Stripe uśpiony do decyzji Michała)
- Sklep vintage online (Butik Vintage Premium to na razie tylko treść na stronie)
- Publiczne wypełnianie przerw na kolor, blokady zasobów (myjka)
- Lista oczekujących, kod SMS przy rezerwacji, program lojalnościowy
- Samoobsługowa rejestracja kolejnych salonów, aplikacja natywna
- Dokończenie funkcji MMA (vouchery, pakiety)
- Koszyk usług i dodatki do wizyty — w v1 wystarczają gotowe połączenia jako osobne pozycje („Koloryzacja ze strzyżeniem") (z `docs/model-uslug.md`)
- Formularz zapytania ze zdjęciem włosów dla usług „na zapytanie" — w v1 konsultacja, telefon albo Instagram (z `docs/model-uslug.md`)
- Okna godzin per usługa (np. analiza kolorystyczna tylko przy świetle dziennym) — w v1 godziny pracy osoby (z `docs/model-uslug.md`)
- Usługi poza salonem: `locationType` i czas dojazdu — w v1 wszystko w salonie albo „na zapytanie" (z `docs/model-uslug.md`)

## Dziennik
- 2026-12-11 — seed: `CLAUDE.md`, `docs/blueprint.md`, `docs/backlog.md`, `docs/HANDOFF.md`, `.claude/agents/` (7 plików); projekt zarejestrowany w `~/optimus/config/projects.yaml`; commit `7bc1ba7`
- 2026-12-11 — dane salonu z ulotki i decyzje D5–D7 (`docs/salon-atelier-nouve.md`, blueprint, CLAUDE.md); commity `9041c94`, `97662d7` (z innej sesji Michała)
- 2026-12-11 — weryfikacja stanu przez PM Atlasa przed sprintem (tylko odczyt, nic nie wdrożono; **stan sprzed włączenia Blaze**):
  - `git status -sb` → `main...origin/main [ahead 3]`, nieśledzony `scripts/seed-availability.mjs` (wariant Admin SDK tego samego seeda co śledzony `seed-availability-rest.mjs`; oba piszą do starej kolekcji głównej `availability`; bez sekretów)
  - `gcloud billing projects describe` → `bookingapp-dev: False`, `bookingapp-prod: False` (brak Blaze)
  - `firebase functions:list` → „No functions found" na dev i prod
  - `firebase functions:secrets:get RESEND_API_KEY --project bookingapp-dev` → błąd 400 „Billing account … is not open"
  - `curl` → 200 dla `https://bookingapp-dev.web.app/b/milosz-mma` i `https://bookingapp-prod.web.app/`
  - `npx tsc -p tsconfig.app.json --noEmit` i `npx tsc --noEmit` w `functions` → bez błędów
  - `npx eslint .` → błąd braku pliku konfiguracyjnego; brak `vitest` w `node_modules`, brak skryptu `test`
  - zainstalowane: `firebase-functions` 6.6.0, `firebase-admin` 12.7.0, `stripe` 17.7.0; runtime `nodejs20` w `firebase.json`; lokalnie Node 24.12.0, firebase-tools 15.5.1, Java 21
  - sprint 1 przeplanowany: zadanie Node 22 przed testem go/no-go, przegląd Stylistki QA przed typami, wydzielone zadanie Frontend na odczyt z nowych ścieżek, Code Reviewer jako bramka zamknięcia
  - sprostowanie: niescommitowane zmiany w `functions/`, opisane wtedy jako praca innej sesji, były pracą Backend Engineera z tej sesji i są scommitowane w `72392d9`
- 2026-12-11 — **plan Blaze na `bookingapp-dev` włączony** na zlecenie Michała: konto rozliczeniowe `01D17A-035BE9-7F17ED`, `billingEnabled: true` (zweryfikowane przez sesję główną). `bookingapp-prod` bez zmian. Alert budżetowy nieustawiony.
- 2026-12-11 — **zadania 3 i 4, wynik GO**, commit `72392d9` „feat: próbna funkcja callable ping na Node 22 (test go/no-go F0)" (`firebase.json`, `functions/package.json`, `functions/src/index.ts`, `functions/src/ping.ts`, `package-lock.json`):
  - funkcja callable v2 `ping` wdrożona na `bookingapp-dev`, `europe-central2`, runtime nodejs22, 256 MiB, najwyżej 2 instancje, bez sekretów i bez dostępu do bazy
  - `curl -X POST -H "Content-Type: application/json" -d '{"data":{}}' https://europe-central2-bookingapp-dev.cloudfunctions.net/ping` → HTTP 200, `{"result":{"ok":true,"region":"europe-central2","runtime":"v22.23.4","ts":"2026-12-11T21:26:45.465Z"}}` (powtórzone przez PM Atlasa; wcześniej dwukrotnie przez inżyniera i sesję główną)
  - polityka czyszczenia obrazów w Artifact Registry ustawiona na 1 dzień
  - niezrobione: aktualizacja `firebase-functions` i `firebase-admin`, próba z sekretem (API Secret Manager wyłączone na dev), wywołanie w emulatorze i z przeglądarki przez SDK, wyzwalacze Firestore v2 w regionie
- 2026-12-11 — ustalenia techniczne z wdrożenia (raport Backend Engineera, przekazany przez sesję główną):
  - `nodejs20` wycofany 2026-10-30; `nodejs22` przestarzały od 2027-04-30; `nodejs24` wspierany do 2028-04-30 → zadanie 9
  - `functions/src/config.ts` deklaruje pięć sekretów i CLI żąda ich przy każdym deployu, także jednej niezwiązanej funkcji → stare funkcje wyłączone z eksportu w `functions/src/index.ts`, pliki źródłowe nietknięte
  - pakiety workspace nie docierają do Cloud Build przez zależność `"*"` → `@bookingapp/shared-types` usunięte z `functions/package.json`; mechanizm do wyboru w zadaniu 9 (rekomendacja: esbuild)
  - `functions` nie ma własnego `package-lock.json` (potwierdzone: pliku nie ma) — Cloud Build instaluje bez przypiętych wersji → zadanie 9
  - `googleapis` wydłuża ładowanie kodu — pierwszy deploy padł na limicie 10 s analizy kodu
  - `functions/src/calendar/auth.ts`: adres przekierowania na sztywno, uprawnienia po `uid` z parametru zapytania bez weryfikacji tożsamości — kod wyłączony, do zastąpienia
  - `npm install` → 45 podatności (4 krytyczne, 16 wysokich), nieanalizowane → zadanie na wejściu F1
  - `ping` jest publiczny, bez App Check
- 2026-12-11 — **zadanie 2 zrobione:** raport Stylistki QA w `docs/model-uslug.md` (plik nieśledzony przez git); cztery blokery kształtu typów przyjęte jako założenia zadania 5; cztery pomysły dopisane do Icebox; pytania do salonu rozpisane w „Czeka na Michała"
- 2026-12-11 — zadania 1 (Frontend Engineer) i 5 (Backend Engineer, tylko `packages/shared-types/src/`) uruchomione równolegle; do sprintu dodane zadanie 9 (docelowy tor wdrażania funkcji); bramka zamknięcia F0 przeniesiona z zadania 4 na zadanie 9
