# Backlog — bookingapp (salony beauty, pierwszy salon Atelier Nouvé)

## Stan projektu (2026-12-13, po wdrożeniu na dev)
**Sprint 2 jest wdrożony na `bookingapp-dev` i rezerwacja działa w chmurze: reguły, indeksy, pięć funkcji, hosting i dane obu salonów (2026-12-13).** Sesja główna potwierdziła przez HTTP wobec żywych funkcji utworzenie, ponowienie, odrzucenie kolizji, odczyt, zmianę terminu i odwołanie rezerwacji, a w przeglądarce Chromium 375 px — katalog Nouvé, krok terminu u Kingi i u Agi oraz stronę MMA na danych z chmury. Wszystko jest wypchnięte: `main` = `origin/main` na commicie `9cb8d8e`, który zawiera też korektę ról (Kinga = fryzjerstwo, Aga = styl i moda). **Zadanie 8 pozostaje otwarte**, bo trzy kryteria są niespełnione: rezerwacja z prawdziwego telefonu (formularza nie przeklikano na żywym adresie nawet w przeglądarce na komputerze), werdykt Site QA i App Check (wyłączony, czeka na Michała). Otwarte bramki: ponowny przegląd `bc45e2b` przez Code Reviewera, ocena zrzutów `popr-*` przez Art Directora, przegląd kodu `seed:dev`. Flow nadal nadaje się do pokazania salonowi, nie prawdziwym klientkom (brak cen, telefonu salonu, potwierdzenia wizyty i treści informacji o danych). **Nowe ryzyko:** baza Firestore w `bookingapp-dev` i `bookingapp-prod` leży w `nam5` (USA) — przed F4 baza prod musi powstać na nowo w UE. `bookingapp-prod` jest bez zmian (aplikacja z kwietnia, `deploy:prod` zablokowany).

## Sprint 1 (2026-12-11 → 2026-12-12) — ZAMKNIĘTY: bezpieczna podstawa pod rezerwacje dla wielu osób (F0)

- [x] **1.** [S][Frontend] ESLint (flat config) i vitest — commity `9079baa`, `84d3403` (`npm test` idzie przez `scripts/run-vitest.mjs`, bo vitest padał przy małej literze dysku w terminalu). Dowód 2026-12-12: `npm run lint` kod 0, `npm run typecheck` kod 0, `npm test` 47 testów w 6 plikach, kod 0.
- [x] **2.** [S][Stylistka QA] Przegląd modelu usług — `docs/model-uslug.md`, commit `1839eff`.
- [x] **3.** [M][Backend] Próbna funkcja `ping` — commit `72392d9` (Node 22), zastąpione torem z zadania 9.
- [x] **4.** [S][Backend] Test go/no-go — GO 2026-12-11.
- [x] **5.** [L][Backend] Nowy model danych w `packages/shared-types/src/model/` (przestrzeń nazw `Model`), typy zastane w `legacy.ts` jako `@deprecated` — commit `86a0a55`.
- [x] **6.** [L][Backend] Reguły Firestore na `tenants/{tid}/...` z custom claims — commity `2926c42`, `b80c706` (po przeglądzie: role `owner`/`staff`, `staffId`, `hasOnly`, limity rozmiaru, zakaz twardego usuwania personelu). `npm run test:rules`: 249 testów (wynik potwierdzony przez sesję główną 2026-12-12; PM nie uruchamiał ponownie, żeby nie zająć portu emulatora w trakcie poprawki opisanej niżej). Reguły nie są wdrożone na żaden projekt — zgodnie z kryterium.
- [x] **7.** [M][Backend] `npm run seed:emulator` — commit `c712371`: `atelier-nouve` (58 dokumentów: 2 osoby, 8 kategorii, 22 usługi, przykładowe wizyty) i `milosz-mma` (16), zapis wyłącznie do emulatorów, stare skrypty seed usunięte.
- [x] **8.** [M][Frontend] Frontend na nowym modelu — commit `b7f2218`: `/b/atelier-nouve` i `/b/milosz-mma` (motyw „cage" w `src/themes/cage/`, ładowany leniwie) renderują się z emulatora na 375 px; rola z custom claims; `src/lib/booking.ts` i `src/lib/slots.ts` usunięte; rezerwacja online wyłączona z komunikatem do czasu `createBooking`. Zrzuty: `C:\Users\mikep\Downloads\bookingapp-zrzuty-2026-12-12\` (10 plików).
- [x] **9.** [M][Backend] Tor wdrażania funkcji — commit `7858977`. Punkty (a) `nodejs24`, (b) bundlowanie esbuildem z wartością z `shared-types`, (c) własny `functions/package-lock.json` — zrobione, dowód `curl` w Dzienniku. Punkt (d) **częściowo**: emulator sprawdzony surowym HTTP i przez SDK `httpsCallable` w Node; wywołanie z prawdziwej przeglądarki wobec chmury (CORS) niesprawdzone → kryterium zadania 8 Sprintu 2. Punkt (e) próba z sekretem — niezrobiona, czeka na zgodę Michała → kryterium zadania 8 Sprintu 2.

**Bramka Code Reviewera:** przegląd zrobiony; jedno ustalenie blokujące (pełne wdrożenie z nowymi regułami bez nowej aplikacji i danych wyłączyłoby stronę) obsłużone blokadą skryptu `deploy:prod` do F4; W1, W2, D3, D4, D5 naprawione w `b80c706`. W3–W7, D1 i D6 rozpisane w Sprincie 2 i w kolejce. PM nie ma w ręku werdyktu z ponownego przeglądu po `b80c706` i `b7f2218` — przegląd tych dwóch commitów wchodzi do bramki Sprintu 2.

**Ogon Sprintu 1 (zamknięty):**
- [x] [S][Backend] Poprawka reguł: osoba edytująca własny profil nie może zmienić `active` ani `order` — commit `5da1b1e`.

### Ocena zamknięcia F0 (2026-12-12)
| Warunek | Stan | Dowód / co dalej |
|---|---|---|
| Funkcja z kodem pakietu workspace wdraża się na Node 24 w `europe-central2` | spełniony | `curl` → 200, `runtime v24.22.1`, `sharedTypes.slotStepMin: 15` (powtórzone przez PM 2026-12-12 10:00 UTC) |
| Lint, typecheck, testy zielone | spełniony | kody 0, 47 testów (PM, 2026-12-12) |
| Testy reguł w emulatorze: anonim nie czyta rezerwacji ani klientek, brak dostępu między salonami | spełniony | 249 testów (sesja główna) |
| Strona MMA działa na nowych ścieżkach | spełniony w emulatorze | zrzuty 375 px; rezerwacja celowo wyłączona do `createBooking` |
| `ping` wywołany z przeglądarki przez SDK wobec chmury | **niespełniony** | sprawdzone tylko SDK w Node wobec emulatora → zadanie 8 Sprintu 2 |
| Wdrożenie funkcji z sekretem z Secret Manager | **niespełniony** | czeka na zgodę Michała → zadanie 8 Sprintu 2; blokuje wdrożenie `createBooking` na dev (klucz HMAC), nie blokuje pracy w emulatorze |
| Nowe reguły, dane i strona na `bookingapp-dev` | **niespełniony** (było „jeśli się zmieści") | czeka na decyzję Michała → zadanie 8 Sprintu 2 |

**Aktualizacja 2026-12-13 (po wdrożeniu na dev):** warunek „wdrożenie funkcji z sekretem" — spełniony (`BOOKING_HMAC_KEY` wersja 1, pięć funkcji wdrożonych, rezerwacja przez HTTP 200); warunek „nowe reguły, dane i strona na `bookingapp-dev`" — spełniony (`curl` 200, odczyty reguł 403 i 200); warunek „wywołanie z przeglądarki przez SDK wobec chmury" — **nadal niespełniony** (funkcje wołano przez HTTP z nagłówkiem Origin, strona w przeglądarce tylko czytała dane). Dowody w Dzienniku.

**Werdykt PM (2026-12-12):** F0 zamknięte warunkowo. Żaden z trzech brakujących warunków nie blokuje startu F1, bo zadania 1–7 Sprintu 2 powstają i są testowane w emulatorze. Wszystkie trzy blokują natomiast zamknięcie F1 (testowa rezerwacja na dev) — dlatego są kryteriami zadania 8, a nie pozycją w kolejce.

## Sprint 2 (2026-12-12 → 2026-12-23) — cel: klientka rezerwuje, odwołuje i zmienia termin w emulatorze, a podwójna rezerwacja jest niemożliwa (F1, część 1)

Sprint nie zamyka F1 — do zamknięcia zostają pozycje z „Następne w kolejce → F1, część 2" (testy Playwright, odbiór Stylistki QA po odpowiedziach salonu).

- [x] **1.** [M][Backend] **Wejście F1: aktualizacja `firebase-functions` (6.6.0) i `firebase-admin` (12.7.0) do bieżących wersji głównych** w `functions/` i w głównym `package.json` (seed i testy reguł używają `firebase-admin`); uśpione pliki z kwietnia wyłączone z kompilacji `tsc` (kodu Stripe nie przepisujemy — zasada twarda 8); zależności, których bundle nie importuje (`googleapis`, `stripe`, `resend`), nie instalują się w chmurze; `NODE_OPTIONS=--enable-source-maps` ustawione dla funkcji; przegląd `npm audit` po aktualizacji. Kryterium: `npm run lint`, `typecheck`, `test`, `test:rules`, `seed:emulator` kod 0; ponowny deploy `ping` na dev, `curl` → 200 z `runtime v24`; w raporcie lista podatności krytycznych i wysokich z podziałem „kod wdrażany / narzędzia / uśpione" — zero krytycznych i wysokich w kodzie wdrażanym albo uzasadnienie każdej. (bez zależności; nie czeka na salon)
- [x] **2.** [L][Backend] **`packages/booking-core`, część A — czas i dostępność.** Nowy pakiet workspace (czysty TS, bez Firebase i UI, importuje tylko `shared-types`): `zonedToInstant(date, minute, tz)` i funkcja odwrotna (W6); okna pracy z `WeeklyAvailability` i `AvailabilityException`; odejmowanie `DayIndex.busy`; siatka 15 min; `minLeadMin` i `horizonDays` z `Tenant.bookingLimits`; „teraz" podawane jako argument, nigdy z zegara ani ze strefy przeglądarki. Kryterium: testy vitest na zmianę czasu 2027-03-28 i 2027-10-31 (Europe/Warsaw), północ i granice dnia, wyjątek zamykający dzień, wyjątek ze zmienionymi godzinami, granice wyprzedzenia i horyzontu; seed używa `zonedToInstant` zamiast własnego liczenia; lint, typecheck, testy kod 0. (bez zależności; pierwszy mały commit ze szkieletem pakietu przed zadaniem 1, bo oba zmieniają główny `package-lock.json`; wartości limitów tymczasowe — pytania 18 i 19 zmienią dane, nie kod)
- [x] **3.** [L][Backend] **`packages/booking-core`, część B — usługa na osi czasu i walidacja (W3).** Rozłożenie wariantu na segmenty `work`/`processing` i `bufferAfterMin`; budowa wpisów `busy` dla dokumentu dnia; reguły kolizji: rezerwacja online koliduje z każdym zajętym odcinkiem (w v1 przerwy na kolor nie wypełnia klientka), wpis z panelu koliduje tylko z `work` — jako jawny parametr; lista wolnych terminów dla jednej osoby i dla „dowolnej osoby" (suma terminów osób z `staffIds`, deterministyczny wybór osoby przy rezerwacji); walidatory dokumentów `Service`, `WeeklyAvailability`, `AvailabilityException` czytanych z bazy: niepuste `staffIds`, co najmniej jeden segment przy `instant`, czasy jako wielokrotność 15 min, `priceGr` całkowite nieujemne albo `null`, zakresy 0–1440, początek przed końcem, brak nakładania zakresów. Kryterium: testy vitest dla każdej reguły kolizji (w tym: bufor blokuje następną wizytę; bufor może wyjść poza godzinę zamknięcia, wizyta nie — założenie tymczasowe do potwierdzenia w pytaniu 17; wizyta kończąca się równo z zamknięciem, usługa dłuższa niż okno pracy), dla „dowolnej osoby" przy jednej osobie zajętej, oraz test odrzucenia każdego rodzaju złego dokumentu; wszystkie 22 usługi z seeda przechodzą walidację. (po 2; reguła przerwy na kolor zgodna z blueprintem — pytanie 5 może ją poluzować dopiero w Icebox; bufor na wartości z seeda — pytanie 17)
- [x] **4.** [L][Backend] **`createBooking` — callable w transakcji.** Wejście: salon, usługa, wariant, osoba albo „dowolna", data, minuta startu, imię, telefon, opcjonalny e-mail i notatka — walidowane po stronie serwera; usługa, wariant, cena i czas czytane z bazy i sprawdzane walidatorem z zadania 3; w jednej transakcji: dokument dnia, rezerwacja, karta klientki z `upcomingBookings` (W5); `startAt`/`endAt` wyliczane wyłącznie przez `zonedToInstant` (W6); identyfikator klientki jako HMAC-SHA256 z `tid` i telefonu w E.164, klucz z Secret Manager w chmurze i stały klucz testowy w emulatorze i seedzie (W4); limit `maxActiveBookingsPerPhone` liczony z wpisów przyszłych; token odwołania zwracany klientce, w bazie tylko skrót; usługi `request` odrzucane. Typy żądania i odpowiedzi w `shared-types` jako pierwszy commit (kontrakt dla zadania 7). Kryterium: testy w emulatorze — 20 równoczesnych rezerwacji jednego terminu daje dokładnie 1 sukces; cena podana z przeglądarki jest ignorowana; termin poza godzinami, w przeszłości, poza horyzontem i przy zepsutym dokumencie usługi jest odrzucany z czytelnym kodem błędu; czwarta rezerwacja na ten sam numer odrzucona; po każdym teście dokument dnia, rezerwacja i karta klientki są zgodne. (po 1 i 3; wdrożenie na dev dopiero w zadaniu 8 — wymaga zgody na Secret Managera)
- [x] **5.** [M][Backend] **`cancelBooking` i `rescheduleBooking`.** Wywołanie przez klientkę z tokenem (porównanie skrótu) albo przez personel z claims; `freeCancelMin` egzekwowany dla klientki, nie dla personelu; zmiana terminu zwalnia stary i zajmuje nowy termin w jednej transakcji (także przy zmianie dnia — dwa dokumenty dni); każda mutacja aktualizuje rezerwację, dokument dnia i kartę klientki razem (W5). Kryterium: testy w emulatorze — odwołany termin wraca do wolnych; zmiana na zajęty termin nie narusza starego; zły token odrzucony bez ujawnienia, czy rezerwacja istnieje; odwołanie po terminie odrzucone; testy rozjazdu: po sekwencji utwórz, zmień, odwołaj `upcomingBookings` i `busy` odpowiadają rezerwacjom; równoczesne odwołanie i zmiana tej samej wizyty kończą się spójnym stanem. (po 4; termin odwołania na wartości tymczasowej 24 h — pytanie 19)
- [x] **6.** [M][Backend] **Ochrona funkcji publicznych (W7) — część kodowa zrobiona, część w chmurze w zadaniu 8.** Wspólna osłona dla `createBooking`, `cancelBooking`, `rescheduleBooking`: App Check wymuszany ustawieniem (wyłączony tylko w emulatorze), limit zapytań na numer telefonu i na adres IP zapisywany po stronie serwera, bez danych osobowych w logach (telefon tylko jako skrót); `ping` dostaje App Check albo znika z eksportu. Kryterium: test w emulatorze — przekroczenie limitu zwraca `resource-exhausted`, a rezerwacja nie powstaje; test, że wywołanie bez App Check jest odrzucane przy włączonym wymuszaniu; przegląd logów z testów: brak numerów telefonów i imion. (po 4; równolegle z 5 — osobne pliki, wspólna osłona scalana na końcu)
- [x] **7.** [L][Frontend] **Zrobione w emulatorze.** **Flow klientki w najwyżej 5 krokach na 375 px, wobec emulatora:** kategoria → usługa i wariant (krok wariantu znika przy jednym) → osoba albo „dowolna" (krok znika przy jednej osobie) → dzień i godzina z `booking-core` na dokumentach dni → dane (imię, telefon wymagany, e-mail opcjonalny) i potwierdzenie; ekran po rezerwacji z linkiem do odwołania i zmiany; strona odwołania i zmiany terminu z tokenem; usługi `request` kierują do konsultacji przez nowe pole `consultationServiceId` w `Service` zamiast heurystyki po nazwie; konflikt terminu z serwera pokazuje komunikat i odświeża terminy. Żadnych kolorów, fontów ani tekstów salonu na sztywno (zasada twarda 7); wygląd domyślny — motyw „nouve" to F3. Kryterium: zrzuty 375 px każdego kroku dla `atelier-nouve` i `milosz-mma`; rezerwacja, zmiana i odwołanie przechodzą w emulatorze od początku do końca; godziny zgodne ze strefą salonu przy przeglądarce ustawionej na inną strefę; `prefers-reduced-motion` uszanowane; lint, typecheck, testy kod 0. (kroki 1–3 od razu, równolegle z zadaniami 1–3; krok terminu po zadaniu 3; wysyłka po kontrakcie z zadania 4; odwołanie i zmiana po zadaniu 5. Budowa na danych tymczasowych; odbiór Stylistki QA czeka na odpowiedzi salonu)
- [ ] **8.** [M][Backend + Site QA] **W TOKU — wdrożone i sprawdzone przez HTTP 2026-12-13; brakuje testu z telefonu, werdyktu Site QA i App Check (szczegóły w „Stan zadań" niżej).** **Wdrożenie na `bookingapp-dev` i domknięcie warunków F0 — tylko po decyzji Michała.** `firestore.indexes.json` przepisany na nowy model (D6); reguły, indeksy, funkcje, hosting i dane salonu na dev (osobna, jawnie potwierdzana komenda ładowania danych — skrypt seed zostaje zablokowany na emulatory); klucz HMAC jako sekret w Secret Manager, zadeklarowany tylko w module funkcji, która go używa; App Check włączony. Kryterium: `curl` → 200 dla `/b/atelier-nouve` i `/b/milosz-mma` na dev; testowa rezerwacja, zmiana i odwołanie z prawdziwej przeglądarki na telefonie (dowodzi też wywołania przez SDK wobec chmury); werdykt Site QA „DEPLOY"; komendy w Dzienniku. (po 4–7; **zablokowane przez Michała:** decyzja o wdrożeniu na dev, zgoda na Secret Managera, App Check)

**Stan zadań na 2026-12-12 wieczorem** (numery commitów sprawdzone w `git log`; liczby testów pochodzą od sesji głównej, PM ich nie powtarzał, żeby nie zakłócać pracy Frontendu w `src/`):
- **Zadanie 1 — zrobione**, commit `fad4ded`: `firebase-functions` 7 i `firebase-admin` 14, uśpiony kod z kwietnia w `functions/legacy/`, punkt wejścia `functions/lib/main.js`, mapy źródeł. Odstępstwo od kryterium: PM nie ma w ręku dowodu ponownego wdrożenia `ping` po aktualizacji ani listy podatności z `npm audit` — oba punkty przechodzą do zadania 8 i do długów.
- **Zadania 2 i 3 — zrobione**, commity `983d062` (część A) i `726eb04` (część B); w `09c9c15` doszedł walidator `validateBusy`.
- **Zadanie 4 — zrobione**, commit `6a69288`: transakcja rezerwacja + dokument dnia + karta klientki, kontrakt w `shared-types`, idempotencja, identyfikator klientki i token przez HMAC z sekretem `BOOKING_HMAC_KEY`, salon testowy w seedzie, `npm run test:functions`, `firebase.test.json` (porty 18080 i 19099).
- **Zadanie 5 — zrobione w zakresie klientki**, commit `09c9c15`: `getBooking`, `cancelBooking`, `rescheduleBooking` po tokenie; link `/b/:tenantSlug/wizyta/:bookingId#t=<token>`. Odstępstwo od kryterium: odwołanie i zmiana przez personel z custom claims nie są zrobione — przechodzą do F2 razem z panelem (decyzja PM: bez panelu nie ma ich jak użyć ani odebrać).
- **Zadanie 6 — część kodowa zrobiona**, commit `09c9c15`: limity prób w kolekcji `rateLimits` (20 na 10 min na adres, 8 na 10 min na numer, 30 rezerwacji na godzinę na salon, 120 na 10 min na adres i 40 na 10 min na wizytę dla funkcji z tokenem); App Check pod jedną stałą `ENFORCE_APP_CHECK`, dziś wyłączony. Do zadania 8: włączenie App Check i decyzja, co z publicznym `ping` (nadal eksportowany, bez App Check).
- **Zadanie 7 — zrobione w emulatorze.** Część 1 `74b8cbb`, część 2 `b9960a4`, część 3 `3b625ff` (formularz danych z wysyłką rezerwacji, ekran po rezerwacji, zarządzanie wizytą), poprawki Art Directora i Stylistki QA `8668a57` (teksty bez słowa „bezpłatnie", tymczasowy tekst zgody, „Dodaj do kalendarza" jako plik .ics tworzony w przeglądarce, „Pokaż na mapie", `viewport-fit=cover`, fokus w `@layer base`, katalog Nouvé 3986 px wysokości). Dowód: bramki na `8668a57` (lint 0, typecheck 0, `npm test` 713 testów w 33 plikach, build bez błędów — sesja główna); Frontend zgłasza 89 z 89 i 83 z 83 sprawdzeń Playwright oraz 39 z 39 dla poprawek. Zastrzeżenia: skrypty Playwright są poza repo, stany błędów sprawdzano na podstawionych odpowiedziach, a odbiór „dla prawdziwych klientek" czeka na dane salonu.
- **Poprawki po drugim przeglądzie kodu**, commit `bc45e2b`: limit na wizytę liczony osobno dla każdego adresu (obca osoba nie zablokuje właścicielki wizyty); sufit salonu sprawdzany po rozpoznaniu ponowienia; kod `too_many_attempts` z opcjonalnym `scope: 'salon'`; adresy IPv6 liczone po prefiksie /64; skrypt `npm run functions:build:cloud`; nowe testy; opisy usług w seedzie. Bramki na `bc45e2b` (sesja główna): `test:rules` 263, `test:functions` 209, `functions:build` bez błędów.
- **Zadanie 8 — w toku (stan 2026-12-13); jedyne otwarte zadanie sprintu.** Wdrożenie na `bookingapp-dev` wykonane i sprawdzone przez sesję główną, commity `4fd122c` (przygotowanie) i `9cb8d8e` (korekta ról), oba na `origin/main`.
  - **Spełnione:** `firestore.indexes.json` z TTL liczników prób; reguły, indeksy, funkcje, hosting i dane salonu na dev; osobna komenda ładowania danych z próbą na sucho (`npm run seed:dev`, zapis dopiero z `--apply`); klucz HMAC jako sekret `BOOKING_HMAC_KEY` w Secret Manager; `curl` 200 dla `/`, `/b/atelier-nouve` i `/b/milosz-mma`; rezerwacja, zmiana terminu i odwołanie wobec żywych funkcji — **przez HTTP z nagłówkiem Origin strony dev, nie z przeglądarki**; komendy w Dzienniku.
  - **Niespełnione — zadanie zostaje otwarte:** (1) rezerwacja, zmiana i odwołanie z prawdziwej przeglądarki na telefonie — formularza nie przeklikano na żywym adresie ani na telefonie, ani w przeglądarce na komputerze, więc wywołanie przez SDK z przeglądarki wobec chmury nadal nie ma dowodu; (2) werdykt Site QA „DEPLOY" — nie zlecony; (3) App Check — `ENFORCE_APP_CHECK = false`, czeka na Michała (konsola Firebase).
  - **Niesprawdzone przy wdrożeniu:** czy limit na adres widzi prawdziwy adres IP klientki; faktyczne kasowanie liczników przez TTL (indeks był w stanie „CREATING"); Safari; alert budżetowy nieustawiony.
  - **Otwarta bramka:** kodu `seed:dev` (`scripts/seed/seed-dev.ts`) nie przejrzał Code Reviewer, a skrypt pisze do bazy w chmurze.
- **Poprawki z przeglądu kodu W1–W6** (przegląd `6a69288` i silnika) — naprawione w `09c9c15`. `npm run emulators` buduje functions i startuje emulator Functions na porcie 5001.

**Kolejność i równoległość:**
- **Od razu, równolegle:** zadanie 2 (Backend, pakiet `booking-core`), zadanie 1 (drugi Backend, `functions/` i zależności — po commicie szkieletu z zadania 2), zadanie 7 kroki 1–3 (Frontend, `src/`).
- **Potem:** 3 (po 2) → 4 (po 1 i 3) → 5 i 6 równolegle (po 4). Frontend dołącza krok terminu po 3, wysyłkę po kontrakcie z 4, odwołanie po 5.
- **Na końcu:** 8 — wdrożone 2026-12-13. Do zamknięcia zadania: test z telefonu (Michał albo Site QA z urządzeniem), werdykt Site QA, App Check. Jeśli App Check nie zostanie włączony do 2026-12-23, ta część zadania 8 przechodzi na Sprint 3, a reszta zamyka się po teście z telefonu i werdykcie Site QA.
- Dwóch inżynierów Backend nie edytuje naraz tego samego katalogu: `packages/booking-core` (2, 3), `functions/` (1, potem 4, 5, 6), `shared-types` tylko w pierwszym commicie zadania 4 i przy polu `consultationServiceId` (zadanie 7 — zmiana typu, reguł i seeda idzie jednym commitem Backendu na prośbę Frontendu).

**Bramki zamknięcia sprintu (nie zadania):**
- Code Reviewer: zadania 2–6 oraz zaległy przegląd `b80c706` i `b7f2218` — bez BLOKUJĄCYCH, przed zadaniem 8. Stan 2026-12-12: przegląd `6a69288` i silnika zakończony werdyktem „można budować dalej" (token wyliczany zaakceptowany, W1–W6 naprawione w `09c9c15`); `09c9c15` przejrzany, znaleziska naprawione w `bc45e2b`. **Bramka otwarta: poprawek z `bc45e2b` nikt jeszcze nie przejrzał ponownie.** PM nie ma potwierdzenia, że przegląd objął `b80c706` i `b7f2218`. **Stan 2026-12-13: wdrożenie na dev odbyło się przed domknięciem tej bramki** (odstępstwo od „przed zadaniem 8"; dotyczy tylko dev, bez prawdziwych danych). Bramka nadal otwarta i rozszerzona o przegląd kodu `seed:dev` z `4fd122c`.
- Art Director: zrzuty 375 px z zadania 7 — prostota i czytelność kroków (nie motyw). Stan 2026-12-12: części 2 i 3 zaakceptowane z poprawkami; decyzje do kroku terminu zapisane w `docs/brief-flow-rezerwacji.md`, punkt 12. **Bramka otwarta: poprawek z `8668a57` (zrzuty `popr-*`) Art Director jeszcze nie oglądał.**
- Stylistka QA: zadanie 7 — przebieg i język bez BLOKERÓW. Stan 2026-12-12: werdykt „można pokazać salonowi po poprawkach tekstów (zrobione w `8668a57`), nie dla prawdziwych klientek" — brakuje cen, telefonu salonu, potwierdzenia wizyty i treści informacji o danych. Część zależna od odpowiedzi salonu (czasy, ceny, co wolno zarezerwować samodzielnie) zostaje otwarta i nie blokuje zamknięcia sprintu, blokuje zamknięcie F1.

**Co zależy od odpowiedzi Kingi i Agi:** żadne zadanie nie czeka ze startem. Silnik i funkcje czytają wszystko z danych salonu, więc odpowiedzi 17 (bufor), 18 (sobota, godziny) i 19 (wyprzedzenie, termin odwołania) zmienią tylko wartości w seedzie. Odpowiedzi 3, 7 i 10 mogą zmienić warianty i podział usług na `instant`/`request` — dotyczy danych i tekstów w zadaniu 7, nie kodu. Odpowiedź 5 (druga klientka w czasie działania farby) nie zmienia v1: przerwę wypełnia tylko personel z panelu.

## Znane ryzyka i długi (stan 2026-12-13)

### Ryzyko nowe (2026-12-13): lokalizacja bazy Firestore
- **Baza Firestore w `bookingapp-dev` i `bookingapp-prod` leży w lokalizacji `nam5` (USA), a nie w UE** (ustalenie sesji głównej przy wdrożeniu). Dla dev nie blokuje — są tam wyłącznie dane fikcyjne. **Przed prawdziwymi klientkami baza prod musi powstać w UE.** Lokalizacji istniejącej bazy nie da się zmienić — trzeba ją utworzyć na nowo. To decyzja Michała i praca przed F4; do tego czasu na prod nie mogą trafić żadne dane klientek.

### Ryzyka przyjęte tymczasowo
- **Numer telefonu nie jest weryfikowany do czasu SMS-ów w F4.** Można zarezerwować wizytę na cudzy numer albo wyczerpać komuś limit aktywnych rezerwacji. Kody błędów `phone_limit_reached` i `online_booking_blocked` zdradzają informację o numerze. Ryzyko przyjęła tymczasowo sesja główna; **do potwierdzenia przez Michała.**
- Progi limitów prób są wartościami tymczasowymi, dobranymi bez danych o ruchu — do przeglądu po pierwszych tygodniach działania.

### Zadanie 8 (wdrożenie na dev) — co zrobione, co zostało (2026-12-13)
Zrobione przy wdrożeniu (fakty od sesji głównej):
- Secret Manager włączony na `bookingapp-dev`, sekret `BOOKING_HMAC_KEY` w wersji 1; wdrożenie z flagą `BOOKING_FUNCTIONS_IN_CLOUD=true`. **Wartości sekretu nie wolno zmieniać bez planu migracji** (zmienia identyfikatory kart klientek).
- TTL na polu `rateLimits.expiresAt` wdrożony w `firestore.indexes.json`; w chwili sprawdzenia w stanie „CREATING".
- Reguły, aplikacja i dane salonu wdrożone razem.

Zostało:
- App Check: klucz reCAPTCHA, inicjalizacja we frontendzie, przełączenie `ENFORCE_APP_CHECK`; decyzja, co z publicznym `ping` — czeka na Michała.
- Rezerwacja, zmiana i odwołanie kliknięciami na żywym adresie z prawdziwego telefonu (w tym Safari); werdykt Site QA.
- Sprawdzenie, czy limit na adres widzi adres klientki, a nie adres pośrednika. Z bazy nie da się tego odczytać, bo identyfikatory liczników są skrótami — potrzebny osobny test (na przykład dwa urządzenia w różnych sieciach albo tymczasowy wpis diagnostyczny bez danych osobowych).
- Potwierdzenie, że TTL faktycznie kasuje liczniki (po przejściu indeksu ze stanu „CREATING"; sprawdzić nie wcześniej niż po dobie, bo kasowanie przez TTL nie jest natychmiastowe).
- Pięć starych indeksów złożonych z kwietnia zostało na dev (wdrożenie bez `--force` ich nie usuwa) — do posprzątania.
- Stare kolekcje główne z kwietnia (`availability`, `services`, `trainers`) zostały w bazie dev nietknięte — do usunięcia po decyzji. W `firestore.rules` w repo nie ma dla nich żadnej reguły zezwalającej (sprawdzone przez PM w pliku), więc powinny być zamknięte; odczytu na żywo nikt nie próbował.
- Kopia dokumentu `tenants/milosz-mma` sprzed nadpisania leży poza repo w katalogu tymczasowym sesji głównej — katalog może zniknąć; jeśli kopia ma zostać, trzeba ją przenieść w trwałe miejsce poza repo.
- Ograniczenie CORS funkcji do domen salonu, gdy domeny będą znane.

**Uwagi operacyjne po wdrożeniu (obowiązują przy każdym kolejnym `deploy:dev`):**
- **Zawsze z flagą.** Wdrożenie bez `BOOKING_FUNCTIONS_IN_CLOUD=true` zaproponuje usunięcie czterech funkcji rezerwacji, a z `--force` je usunie. PowerShell: `$env:BOOKING_FUNCTIONS_IN_CLOUD = 'true'; npm run deploy:dev`. Bash: `BOOKING_FUNCTIONS_IN_CLOUD=true npm run deploy:dev`.
- **Hosting nie ma `predeploy`** — przed wdrożeniem trzeba ręcznie `npm run build`, inaczej pójdzie stara zawartość `dist/`. (Functions mają `predeploy` z typecheckiem i buildem.)
- Nie używać `--force` bez decyzji: usuwa funkcje spoza bundla i stare indeksy.

### Długi techniczne
- Brak skryptu migracyjnego na wypadek rotacji klucza HMAC: po zmianie klucza identyfikatory klientek przestają się zgadzać z istniejącymi kartami.
- Brak skryptu `rebuildDayIndex` (odtworzenie dokumentów dni z rezerwacji).
- Braki API silnika zgłoszone przez Frontend: powód niedostępności dnia, pomocniki tygodnia, najbliższy wolny termin, porównanie stref. Dziś żyją w `src/lib/slotCalendar.ts` — kandydaci do przeniesienia do `booking-core`.
- Paczka frontendu ma około 700 kB przy progu 500 kB.
- Brak pola rodzaju wariantów w `Model.Service` (na przykład `variantKind: 'hair_length'`) — nagłówek kroku wariantu to dziś ogólne „Wybierz opcję".
- Teksty zależne od salonu żyją w `src/lib/salonTexts.ts` zamiast w dokumencie salonu (napięcie z zasadą twardą 7).
- Zmiana `slotStepMin` na rzadszą siatkę zablokuje zmianę terminu online dla wizyt umówionych na starej siatce.
- Plik .ics z „Dodaj do kalendarza" nie był otwierany w żadnej aplikacji kalendarza.
- Bezpieczny margines dolny (`viewport-fit=cover` dodane w `8668a57`) niesprawdzony na iPhonie.
- Stany błędów flow sprawdzane na podstawionych odpowiedziach, nie na prawdziwych błędach serwera. (2026-12-13: same funkcje na dev zwracają poprawne kody błędów przez HTTP — `slot_unavailable/collision`, 404 `booking_not_found`; reakcji strony na nie w przeglądarce nadal nikt nie oglądał.)
- Salon nie dostaje powiadomienia o nowej rezerwacji, dopóki nie ma panelu (F2) i powiadomień (F4).
- Skrypty Playwright (sprawdzenia flow zgłoszone przez Frontend) istnieją poza repo.
- `npm audit fix` w katalogu głównym — niezrobione.
- Niesprawdzone: Safari na iOS, czytnik ekranu, Lighthouse.

### Reguły tymczasowe do potwierdzenia przez salon
- Po terminie bezpłatnego odwołania klientka nie odwoła ani nie przesunie wizyty online. Skutek uboczny: wizyta umówiona później niż ten termin (dziś 24 h przed wizytą) w ogóle nie da się zmienić online.
- Czy usługa `przedluzanie-podciagniecie` ma mieć przypisaną konsultację.
- Rekomendacje Stylistki QA z 2026-12-12 — **pytania do salonu, nie ustalenia**: odwołanie online zawsze do startu wizyty zamiast do 24 h (z oznaczeniem jako późne); limit 5 zamiast 3 wizyt na numer; starty co 30 minut zamiast co 15; bufor po usługach fryzjerskich; balayage i odświeżenie blondu jako jeden segment pracy; czwarty próg długości włosów dla koloru; połączenie kategorii „Pielęgnacja i regeneracja" z „Hair Spa" oraz Analiz, Stylizacji i Metamorfoz w „Styl i wizerunek"; odrost ze strzyżeniem jako osobna usługa; ceny i telefon salonu przed startem. Pytania do wysłania: `docs/model-uslug.md`, sekcja „Pytania do salonu — druga tura".
- Wcześniejsze reguły tymczasowe silnika: bufor może wyjść poza godzinę zamknięcia, wizyta nie (pytanie 17); wartości wyprzedzenia, horyzontu i terminu odwołania (pytania 18 i 19); przerwę na kolor wypełnia tylko personel (pytanie 5).

## Czeka na Michała

### KOREKTA RÓL (2026-12-13, od Michała) — ZROBIONE, commit `9cb8d8e`
**Kinga = fryzjerstwo, Aga (Agnieszka) = styl i moda** — odwrotnie, niż przyjęto z ulotki. Poprawione wcześniej: `docs/salon-atelier-nouve.md` i podgląd w `preview/` (commit `3f7ad96`). Poprawione w `9cb8d8e` przez sesję prowadzącą sprint: seed, testy, `docs/model-uslug.md`, `docs/blueprint.md`, `CLAUDE.md`, `.claude/agents/art-director.md`. Dane na `bookingapp-dev` załadowano już z poprawnym przypisaniem — na żywym adresie krok terminu pokazuje podcięcie grzywki u Kingi i analizę kolorystyczną u Agi. Lista pytań do salonu z poprawnymi rolami: `docs/lista-dla-salonu.md`. Nowość: Aga będzie miała osobny sklep (butik vintage & premium, stacjonarnie i online) — podgląd w `preview/nouve/butik/`, poza zakresem v1 rezerwacji (Icebox: sklep vintage online). Statyczny podgląd dla salonu żyje w `preview/` i nie dotyka aplikacji, reguł ani funkcji.

Krótka, ponumerowana lista decyzji jest w `docs/HANDOFF.md`; niżej szczegóły i daty zgłoszenia.

### Blokują zamknięcie zadania 8 Sprintu 2
- (2026-12-12) **App Check na `bookingapp-dev`** — rejestracja aplikacji internetowej i klucza reCAPTCHA wymaga kliknięcia w konsoli Firebase. Dziś funkcje rezerwacji na dev są publiczne bez App Check; chronią je tylko limity prób.
- (2026-12-13) **Test z prawdziwego telefonu na `https://bookingapp-dev.web.app/b/atelier-nouve`** — rezerwacja, zmiana terminu i odwołanie kliknięciami (najlepiej iPhone z Safari). Wpisywać wyłącznie dane fikcyjne; rekord testowy do usunięcia po teście. Może to zrobić Michał albo Site QA, jeśli dostanie urządzenie.
- (2026-12-11) **Alert budżetowy na koncie rozliczeniowym `01D17A-035BE9-7F17ED`** — nadal nieustawiony, a funkcje publiczne już działają w chmurze. Rekomendacja: ustawić od razu — to jedyne zabezpieczenie kosztów przy nadużyciu, dopóki App Check jest wyłączony.

### Decyzja przed F4: lokalizacja bazy prod
- (2026-12-13) **Baza Firestore w `bookingapp-prod` (i w dev) leży w `nam5` (USA).** Przed prawdziwymi klientkami baza prod musi powstać w UE; lokalizacji istniejącej bazy nie da się zmienić, trzeba ją utworzyć na nowo. Rekomendacja: nowa baza prod w UE przed F4, razem z włączeniem planu Blaze na prod — dane klientek salonu z Krosna nie powinny leżeć poza UE. Dev może zostać w `nam5`, dopóki są tam wyłącznie dane fikcyjne. Sposób (nowa baza w tym samym projekcie albo nowy projekt) do rozpoznania przez Backend, zanim Michał zdecyduje.

### Blokują pokazanie flow prawdziwym klientkom
- (2026-12-12) **Nazwa prawna administratora danych i treść informacji o danych** — dziś strona informacji o danych jest zaślepką, a tekst zgody jest tymczasowy.
- (2026-12-12) **Dopisek przy polu uwagi o danych o zdrowiu.** Tymczasowo: „Nie wpisuj tu informacji o zdrowiu ani alergiach — powiedz o nich w salonie." Do zatwierdzenia albo zmiany.
- (2026-12-12) **Potwierdzenie ryzyka niezweryfikowanego numeru telefonu do F4** (opis w „Znane ryzyka i długi").

### Do decyzji, nie blokują sprintu
- (2026-12-12) Osiągnięcia trenera w `src/themes/cage/content.ts` — niewyświetlane, wymagają potwierdzenia treści, zanim trafią na stronę MMA. Niski priorytet.

### Odpowiedzi Kingi i Agi — dwie tury pytań w `docs/model-uslug.md` (Michał wysyła sam, decyzja 2026-12-12; odpowiedzi jeszcze nie ma)
- **Stan 2026-12-13:** druga tura w `docs/model-uslug.md` ma już poprawne imiona (po korekcie ról); Michał dostał poprawioną wiadomość 2026-12-13 i przyśle odpowiedzi.
- **Najpierw:** 3 (progi długości włosów), 5 (druga klientka w czasie działania farby), 7 i 10 (co klientka rezerwuje sama, a co po konsultacji), 17 (czas między klientkami), 18 (sobota, godziny obu osób), 19 (minimalne wyprzedzenie, termin odwołania).
- **Przed odbiorem flow klientki przez Stylistkę QA (zamknięcie F1):** 1, 2, 4, 6, 8, 9, 11, 12, 14, 15.
- **Mogą poczekać:** 16 — przed F2; 20 — przed F4; 13 — pozycja z Icebox.
- **Druga tura (2026-12-12): 21 pytań** napisanych językiem salonu, w sekcji „Pytania do salonu — druga tura (2026-12-12)". Obejmują odwołania, limit wizyt na numer, horyzont, godzinę zamknięcia, siatkę startów, łączenie usług i kategorii, przygotowanie do wizyty, płatności, telefon salonu, dojazd, vouchery i sposób powiadamiania salonu. Przed pokazaniem flow prawdziwym klientkom potrzebne są także ceny i telefon salonu.
- Poza turami: czy `przedluzanie-podciagniecie` ma mieć konsultację; czy po terminie odwołania klientka ma móc zmienić termin online (pokrywa się z pytaniami 1 i 2 drugiej tury).

### Sprawy z długim terminem — zacząć teraz
- (2026-12-11) Zakup domeny (D6); rekomendacja `ateliernouve.pl`, wolność potwierdzić u rejestratora. Potrzebna do DNS dla Resend i do `rezerwacja.<domena>`.
- (2026-12-11) Konto SMSAPI.pl i rejestracja nazwy nadawcy (koszt SMS po stronie salonu).

### Mogą poczekać (potrzebne przed wskazaną fazą)
- (2026-12-11) Umowa powierzenia danych z salonem, w tym podstawa prawna dla notatek o alergiach — przed F2 (karta klientki); zakres usuwania danych klientki obejmuje też kopię telefonu w rezerwacjach.
- (2026-12-11) Oryginalne pliki graficzne: logo, zdjęcia, nazwy fontów z Canvy — przed F3.
- (2026-12-11) Model rozliczenia z salonem — przed F4.
- (2026-12-11) Plan Blaze na `bookingapp-prod` — przed F4.

Załatwione: plan Blaze na `bookingapp-dev` (2026-12-11); Node 24 dla Functions (decyzja 2026-12-12, blueprint D8); sposób wysłania pytań do salonu (2026-12-12); wypchnięcie commitów na `origin/main` (2026-12-13, `main` = `origin/main` na `9cb8d8e`); Secret Manager na `bookingapp-dev` z sekretem `BOOKING_HMAC_KEY` (2026-12-13); wdrożenie strony, reguł i danych na `bookingapp-dev` (2026-12-13); korekta ról Kingi i Agi (2026-12-13, `9cb8d8e`). Ustalone wcześniej: import z Booksy po starcie (D5), bez blokady zasobów w v1 (D7).

## Następne w kolejce

### Można zlecić w dowolnej chwili (tylko odczyt, poza limitem sprintu do decyzji sesji głównej)
- [S][Stylistka QA] Weryfikacja opisów 22 usług w `scripts/seed/seed-data.ts` — napisał je inżynier, nie salon. Kryterium: lista opisów do poprawy z proponowanym brzmieniem.

### F1, część 2 (Sprint 3 — do zamknięcia F1)
- [M][Frontend + Site QA] Testy Playwright na widoku telefonu: rezerwacja, zmiana, odwołanie wobec emulatora (weryfikacja F1 z blueprintu; dziś testy Playwright istnieją poza repo — przenieść do repo).
- [S][Backend] Skrypt `rebuildDayIndex` — odtwarza dokumenty dni i `upcomingBookings` z rezerwacji; test: po zepsuciu indeksu wynik równy stanowi sprzed zepsucia.
- [M][Frontend] Rozmiar paczki: około 700 kB przy progu 500 kB — podział i leniwe ładowanie panelu, pomiar Lighthouse mobile ≥ 90 na stronie rezerwacji.
- [S][Frontend] Cztery uśpione pliki na starych typach (`src/themes/cage/dormant/PackagePicker.tsx`, `ConfirmationPage.tsx`, `BookingConfirmation.tsx`, `GoogleCalendarConnect.tsx`) — wyłączyć z kompilacji albo usunąć, potem spłaszczyć eksport `shared-types`.
- [S][Backend] `description` w `Service`: wymagane w typie, opcjonalne w regułach — ujednolicić (rekomendacja: opcjonalne w obu, strona pokazuje usługę bez opisu).
- [S][Stylistka QA] Odbiór flow klientki po odpowiedziach salonu i po wprowadzeniu prawdziwych czasów i cen do danych.
- [S][Backend] Jeden plik bundla na wszystkie funkcje: ciężkie pakiety ładowane leniwie, pomiar czasu zimnego startu `createBooking` na dev.
- [M][Backend] Przeniesienie do `booking-core` pomocników z `src/lib/slotCalendar.ts` (powód niedostępności dnia, pomocniki tygodnia, najbliższy wolny termin, porównanie stref) z testami vitest — po scommitowaniu części 3 flow.
- [S][Backend] Skrypt migracyjny na rotację klucza HMAC (przeliczenie identyfikatorów kart klientek) — przed startem produkcyjnym.
- [S][Site QA] Sprawdzenie na iPhonie: bezpieczny margines dolny, dolny pasek w Safari, otwarcie pliku .ics w kalendarzu; przegląd z czytnikiem ekranu.
- [S][Code Reviewer] Ponowny przegląd `bc45e2b` oraz przegląd kodu `seed:dev` z `4fd122c` (skrypt pisze do bazy w chmurze: blokada projektu, próba na sucho, nadpisywanie istniejących dokumentów); [S][Art Director] ocena zrzutów `popr-*` po `8668a57` — domknięcie bramek Sprintu 2. Kryterium: werdykty bez BLOKUJĄCYCH.
- [S][Site QA] Kontrola żywego adresu `https://bookingapp-dev.web.app` po wdrożeniu 2026-12-13: widok telefonu, dostępność, Lighthouse, dane osobowe, przejście rezerwacji kliknięciami. Kryterium: werdykt DEPLOY albo lista blokerów (kryterium zadania 8).
- [S][Backend] Sprzątanie dev po wdrożeniu: pięć starych indeksów złożonych z kwietnia, stare kolekcje główne (`availability`, `services`, `trainers`), potwierdzenie stanu indeksu TTL i kasowania liczników. Kryterium: lista indeksów na dev zgodna z `firestore.indexes.json`; usuwanie kolekcji dopiero po zgodzie Michała.
- [S][Backend] Sprawdzenie, czy limit prób na adres widzi adres klientki, a nie pośrednika. Kryterium: dowód z dwóch różnych sieci albo z wpisu diagnostycznego bez danych osobowych.
- [S][Backend] Rozpoznanie, jak przenieść bazę prod do UE (nowa baza w projekcie albo nowy projekt, skutki dla hostingu, funkcji i reguł) — tylko notatka z rekomendacją dla Michała, bez zmian w chmurze. Przed F4.
- [S][Backend] `predeploy` dla hostingu albo skrypt `deploy:dev`, który sam buduje aplikację i ustawia flagę `BOOKING_FUNCTIONS_IN_CLOUD` — żeby wdrożenie bez flagi nie mogło usunąć funkcji rezerwacji. Kryterium: `npm run deploy:dev` bez ręcznych kroków daje ten sam zestaw pięciu funkcji.
- [S][Backend] Pole rodzaju wariantów w `Model.Service` (np. `variantKind`) z regułami i seedem, żeby nagłówek kroku mógł brzmieć „Wybierz długość włosów".
- [M][Backend + Frontend] Teksty zależne od salonu z `src/lib/salonTexts.ts` do dokumentu salonu — przed drugim salonem albo w F3, co nastąpi wcześniej.
- [S][Backend] `npm audit fix` w katalogu głównym i lista podatności z podziałem „kod wdrażany / narzędzia / uśpione" (zaległe kryterium zadania 1).
- Usunięcie danych klientki na żądanie (karta i kopie telefonu w rezerwacjach) — zaprojektować razem z kartą klientki w F2; zapisane tu, żeby nie zginęło (W4).

### Dalej
- F2: powiadomienie salonu o nowej rezerwacji i odwołaniu (najprostsza wersja w panelu, pełna w F4 — sposób według odpowiedzi na pytanie 20 drugiej tury); agenda dzień / 3 dni, ręczna rezerwacja (koliduje tylko z segmentami `work`), odwołanie i zmiana terminu przez personel z custom claims (przeniesione z zadania 5 Sprintu 2), blokady, karta klientki, edytor usług, PWA i push; zarządzanie personelem przez funkcję serwera z `revokeRefreshTokens` przy odbieraniu roli (D1) i nadawaniem `staffId`; receptury koloru jako podkolekcja przy klientce.
- F3: motyw „nouve", `sites/nouve` (Astro), multi-site hosting; fonty hostowane lokalnie — także fonty motywu „cage", dziś z Google Fonts.
- F4: SMSAPI, skan przypomnień, e-maile z brandingiem salonu, uruchomienie na domenie; **odblokowanie `deploy:prod`**; próbny wyzwalacz Firestore v2 w `europe-central2` przed zaprojektowaniem powiadomień; `onBookingChange` na nowych ścieżkach.
- Po starcie: import z Booksy (eksport i umowa powierzenia danych) i przełączenie linków.
- `functions/src/calendar/auth.ts` nie wolno włączyć w obecnej postaci (adres przekierowania na sztywno, uprawnienia po `uid` z parametru zapytania) — do zastąpienia, jeśli integracja z Google Calendar wróci do zakresu.

## Icebox (poza bieżącą fazą — nie ruszać)
- Zadatki i płatności online, w tym `createCheckoutSession` za bramką `paymentMode` z blueprintu F1 — Stripe uśpiony do decyzji Michała (zasada twarda 8)
- Sklep vintage online (Butik Vintage Premium to na razie tylko treść na stronie)
- Publiczne wypełnianie przerw na kolor, blokady zasobów (myjka)
- Lista oczekujących, kod SMS przy rezerwacji, program lojalnościowy
- Samoobsługowa rejestracja kolejnych salonów, aplikacja natywna
- Dokończenie funkcji MMA (vouchery, pakiety)
- Trening grupowy MMA (12 osób na jeden termin) — model zakłada jedną rezerwację na termin; funkcja MMA, salon nie jest priorytetem (z raportu Backend Engineera, 2026-12-12)
- Odrost ze strzyżeniem jako osobna usługa i inne gotowe połączenia — zmiana danych, tylko po odpowiedzi salonu (pytanie 7 drugiej tury)
- Koszyk usług i dodatki do wizyty — w v1 gotowe połączenia jako osobne pozycje (z `docs/model-uslug.md`)
- Formularz zapytania ze zdjęciem włosów dla usług „na zapytanie" — w v1 konsultacja, telefon albo Instagram (z `docs/model-uslug.md`)
- Okna godzin per usługa (np. analiza kolorystyczna przy świetle dziennym) — w v1 godziny pracy osoby (z `docs/model-uslug.md`)
- Usługi poza salonem: `locationType` i czas dojazdu (z `docs/model-uslug.md`)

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
- 2026-12-12 — **zadania 1 i 5 zrobione:** `9079baa` (ESLint flat config i vitest), `84d3403` (`npm test` przez `scripts/run-vitest.mjs` — vitest padał przy małej literze dysku w terminalu; biblioteka do testów reguł), `86a0a55` (model danych w `packages/shared-types/src/model/`, typy zastane w `legacy.ts`); dokumenty Sprintu 1 scommitowane w `1839eff`
- 2026-12-12 — **zadanie 9, tor wdrażania funkcji**, commit `7858977`: `firebase.json` → `nodejs24`, `functions/build.mjs` (esbuild), `functions` poza workspaces npm z własnym `package-lock.json` (po `npm install` trzeba `npm run functions:install`), `predeploy` robi typecheck i build
  - `curl -X POST -H "Content-Type: application/json" -d '{"data":{}}' https://europe-central2-bookingapp-dev.cloudfunctions.net/ping` → HTTP 200, `{"result":{"ok":true,"region":"europe-central2","runtime":"v24.22.1","sharedTypes":{"slotStepMin":15,"defaultTimezone":"Europe/Warsaw"},"ts":"2026-12-12T10:00:57.961Z"}}` (PM Atlas; wcześniej sesja główna)
  - emulator Functions: `ping` wywołany surowym HTTP i przez SDK `httpsCallable` w Node (raport inżyniera)
  - niesprawdzone: wywołanie z prawdziwej przeglądarki wobec chmury (CORS), próba z sekretem, logi Cloud Build
- 2026-12-12 — **zadania 6 i 7:** reguły `2926c42` (210 testów) i `b80c706` po przeglądzie (249 testów: role `owner`/`staff`, claim `staffId`, `hasOnly` na dokumentach publicznych, limity rozmiaru, zakaz twardego usuwania personelu, `staffPrivate` czyta `owner` albo sama osoba); seed `c712371` (`atelier-nouve` 58 dokumentów, `milosz-mma` 16; Kinga i Aga z rolą `owner`, konto `personel.test@example.com` z rolą `staff` bez `staffId`; blokada zapisu poza emulatory sprawdzona). Reguły niewdrożone na żaden projekt
- 2026-12-12 — **zadanie 8:** `b7f2218` — frontend na nowym modelu; jedyny zapis z przeglądarki to godziny tygodniowe personelu; `src/lib/booking.ts` i `src/lib/slots.ts` usunięte (potwierdzone listą katalogu `src/lib`); tryb `npm run dev:emulators`; zrzuty 375 px w `C:\Users\mikep\Downloads\bookingapp-zrzuty-2026-12-12\` (10 plików)
- 2026-12-12 — **przegląd Code Reviewera:** jedno ustalenie blokujące (pełne wdrożenie z nowymi regułami bez nowej aplikacji i danych wyłączyłoby stronę) → skrypt `deploy:prod` w `package.json` kończy się błędem z komunikatem do F4; W1, W2, D3, D4, D5 naprawione w `b80c706`; W3–W7 → zadania 2–6 Sprintu 2; D1 → F2; D6 → zadanie 8 Sprintu 2
- 2026-12-12 — **decyzje Michała:** Functions na Node 24 (blueprint D8); pytania do Kingi i Agi wysyła sam
- 2026-12-12 — **weryfikacja PM Atlasa przy zamknięciu Sprintu 1:** `git status -sb` → `main...origin/main [ahead 13]`, drzewo robocze czyste; `npm run lint` kod 0; `npm run typecheck` kod 0; `npm test` → 6 plików, 47 testów, kod 0; `curl` do `ping` → 200 (wyżej). `npm run test:rules` nieuruchamiane przez PM (trwa poprawka reguł u Backend Engineera; wynik 249 pochodzi od sesji głównej). Hosting dev i prod nadal serwuje aplikację z kwietnia (informacja sesji głównej, niesprawdzana ponownie)
- 2026-12-12 — **Sprint 1 zamknięty, F0 zamknięte warunkowo** (tabela w sekcji Sprintu 1); zaplanowany Sprint 2 (F1, część 1); zmiany w blueprincie: D8, role i trzy poziomy danych personelu, `startAt`/`endAt` jako pochodne, tor wdrażania funkcji
- 2026-12-12 (wieczór) — **Sprint 2, zadania 1–6 zrobione lokalnie** (`git log --oneline -12`): `983d062` i `726eb04` (silnik `booking-core`, części A i B), `fad4ded` (`firebase-functions` 7, `firebase-admin` 14, `functions/legacy`, `lib/main.js`), `6a69288` (`createBooking`), `09c9c15` (`getBooking`, `cancelBooking`, `rescheduleBooking` po tokenie, limity prób, poprawki W1–W6, `validateBusy`); flow klientki `74b8cbb` (część 1) i `b9960a4` (część 2); brief Art Directora `06a45d2`; klikalny podgląd dla salonu `55d189b`
  - bramki strony serwera na `09c9c15` (uruchomione przez sesję główną): `npm run test:rules` 263, `npm run test:functions` 199, testy jednostkowe functions i packages 461, `npm run functions:build` bez błędów; pełne `npm test` i `npm run build` odłożone do zakończenia części 3 flow
  - weryfikacja PM (tylko odczyt): `git status -sb` → `main...origin/main [ahead 24]`; w drzewie roboczym niescommitowana część 3 flow w `src/` (13 plików zmienionych, nowe m.in. `src/pages/public/visit/`, `src/lib/bookingApi.ts`, `src/lib/manageApi.ts`, `src/pages/public/DataInfoPage.tsx`); `functions/package.json` → `firebase-functions ^7.4.0`, `firebase-admin ^14.6.0`, `main: lib/main.js`; `functions/build.mjs` → dwa bundle i flaga `BOOKING_FUNCTIONS_IN_CLOUD`; `functions/src/booking/callables.ts` → `ENFORCE_APP_CHECK = false`
  - nic nie wypchnięto i nic nie wdrożono: na `bookingapp-dev` tylko `ping`, hosting dev i prod serwuje aplikację z kwietnia (informacja sesji głównej, PM nie sprawdzał ponownie)
- 2026-12-12 (wieczór) — **Art Director:** krok terminu zaakceptowany z pięcioma poprawkami; decyzje dopisane do `docs/brief-flow-rezerwacji.md` (punkt 12). **Code Reviewer:** `6a69288` i silnik — „można budować dalej"; przegląd `09c9c15` trwa
- 2026-12-12 (wieczór) — odstępstwa od kryteriów zapisane przez PM: ścieżka personelu w `cancelBooking` i `rescheduleBooking` przeniesiona do F2; ponowne wdrożenie `ping` i raport `npm audit` z zadania 1 bez dowodu; `ping` nadal publiczny bez App Check
- 2026-12-12 (zamknięcie sesji) — **zadanie 7 zrobione w emulatorze; w Sprincie 2 zostało tylko zadanie 8** (`git log --oneline -6`, `git status -sb` → `main...origin/main [ahead 28]`, drzewo robocze czyste przed edycją dokumentów — sprawdzone przez PM): `3b625ff` (flow część 3), `eeac442` (dokumenty), `bc45e2b` (poprawki po drugim przeglądzie kodu), `8668a57` (poprawki Art Directora i Stylistki QA)
  - bramki uruchomione przez sesję główną (PM nie powtarzał): na `8668a57` `npm run lint` kod 0, `npm run typecheck` kod 0, `npm test` 713 testów w 33 plikach, `npm run build` bez błędów; na `bc45e2b` `npm run test:rules` 263, `npm run test:functions` 209, `npm run functions:build` bez błędów
  - Frontend zgłasza 89 z 89 i 83 z 83 sprawdzeń Playwright oraz 39 z 39 dla poprawek; skrypty są poza repo, PM ich nie widział
  - potwierdzone przez PM w plikach: `index.html` ma `viewport-fit=cover`; `package.json` ma skrypt `functions:build:cloud`; `src/lib/salonTexts.ts` istnieje
  - bramki: Code Reviewer przejrzał `6a69288` i `09c9c15`, znaleziska naprawione, `bc45e2b` bez ponownego przeglądu; Art Director zaakceptował części 2 i 3 z poprawkami, `8668a57` jeszcze nie oglądał; Stylistka QA: „można pokazać salonowi, nie dla prawdziwych klientek"
  - nic nie wypchnięto i nic nie wdrożono
- 2026-12-12 (zamknięcie sesji) — druga tura pytań do salonu (21 pytań) dopisana do `docs/model-uslug.md`; rekomendacje Stylistki QA zapisane jako pytania, nie jako ustalenia
- 2026-12-13 — **korekta ról od Michała: Kinga = fryzjerstwo, Aga = styl i moda.** Podgląd i `docs/salon-atelier-nouve.md` w `3f7ad96` (osobna sesja; także strona butiku Agi w `preview/nouve/butik/`); seed, testy, `docs/model-uslug.md`, `docs/blueprint.md`, `CLAUDE.md`, `.claude/agents/art-director.md` w `9cb8d8e`. Druga tura pytań ma poprawne imiona; Michał dostał poprawioną wiadomość do salonu
- 2026-12-13 — **Sprint 2 wdrożony na `bookingapp-dev`; zadanie 8 w toku** (wszystko niżej wykonała i sprawdziła sesja główna, o ile nie zaznaczono inaczej):
  - commity na `origin/main`: `4fd122c` (`npm run seed:dev` z próbą na sucho, TTL liczników prób w `firestore.indexes.json`, `preview/**` poza lintem) i `9cb8d8e` (korekta ról). PM: `git rev-parse main origin/main` → oba `9cb8d8e`, `git status --short` puste przed edycją dokumentów
  - bramki przed commitem: `npm run lint` kod 0, `npm run typecheck` kod 0, `npm test` 34 pliki / 746 testów, `npm run build` kod 0, `npm run functions:build` kod 0, `npm run test:rules` 263, `npm run test:functions` 5 plików / 214
  - Secret Manager włączony na `bookingapp-dev`; sekret `BOOKING_HMAC_KEY` w wersji 1 utworzony przez gcloud; przy wdrożeniu CLI samo nadało kontu funkcji dostęp do sekretu
  - dane: `npm run seed:dev -- --apply` → 43 dokumenty (`atelier-nouve` 35, `milosz-mma` 8), odczyt kontrolny zgodny. Nadpisany jeden istniejący dokument `tenants/milosz-mma` (stary model); kopia sprzed nadpisania poza repo, w katalogu tymczasowym sesji. Stare kolekcje główne z kwietnia (`availability`, `services`, `trainers`) nietknięte
  - wdrożenie: `BOOKING_FUNCTIONS_IN_CLOUD=true npm run deploy:dev -- --non-interactive` → kod 0. Wdrożone: reguły Firestore; indeksy (TTL na `rateLimits.expiresAt`, stan „CREATING" w chwili sprawdzenia); pięć funkcji w `europe-central2` na Node 24 (`ping`, `createBooking`, `getBooking`, `cancelBooking`, `rescheduleBooking`); hosting. Pięć starych indeksów złożonych z kwietnia zostało (wdrożenie bez `--force`)
  - `curl` → 200 dla `https://bookingapp-dev.web.app/`, `/b/atelier-nouve`, `/b/milosz-mma` (powtórzone przez PM 2026-12-13: trzy razy 200); `ping` → 200
  - rezerwacja przez HTTP wobec żywych funkcji, z nagłówkiem Origin strony dev, dane fikcyjne: utworzenie 200; ponowienie z tym samym kluczem zwraca tę samą rezerwację; druga rezerwacja tego terminu odrzucona `slot_unavailable/collision`; odczyt 200; zły token 404 `booking_not_found`; zmiana terminu 200; odwołanie 200; dokument dnia po odwołaniu ma pustą listę zajętości. Rekordy testowe (rezerwacja i karta klientki) usunięte z bazy po teście
  - reguły na żywo: odczyt bez logowania `rateLimits`, `clients`, `bookings` → 403; salon, usługi, dokumenty dni → 200. Logi funkcji bez imienia i telefonu. Liczniki prób powstają (create-ip, create-phone, create-tenant, manage-ip, manage-booking)
  - przeglądarka Chromium 375 px na żywym adresie: katalog Nouvé, krok terminu u Kingi (podcięcie grzywki) i u Agi (analiza kolorystyczna), strona MMA — z danych z chmury; zrzuty w `C:\Users\mikep\Downloads\bookingapp-zrzuty-2026-12-12\dev-live\`
  - **niesprawdzone:** przejście formularza rezerwacji kliknięciami w przeglądarce na żywym adresie; prawdziwy telefon i Safari; czy limit na adres widzi prawdziwy adres IP klientki; faktyczne kasowanie przez TTL; werdykt Site QA; App Check (wyłączony — PM potwierdził w pliku `ENFORCE_APP_CHECK = false`); alert budżetowy
  - **ustalenie:** baza Firestore w `bookingapp-dev` i `bookingapp-prod` leży w `nam5` (USA) → ryzyko i decyzja Michała przed F4
  - **uwaga operacyjna:** `deploy:dev` bez `BOOKING_FUNCTIONS_IN_CLOUD=true` zaproponuje usunięcie funkcji rezerwacji (z `--force` usunie); hosting nie ma `predeploy` (PM potwierdził w `firebase.json`: `predeploy` jest tylko przy functions) — przed wdrożeniem ręcznie `npm run build`
  - odstępstwo zapisane przez PM: wdrożenie odbyło się przy otwartej bramce Code Reviewera (`bc45e2b` bez ponownego przeglądu, `seed:dev` bez przeglądu) i bez ustawionego alertu budżetowego
