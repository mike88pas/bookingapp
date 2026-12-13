# HANDOFF — stan dla nowej instancji (2026-12-12, zamknięcie sesji)

## KOREKTA RÓL 2026-12-13 — przeczytaj najpierw
Michał poprawił: **Kinga = fryzjerstwo, Aga = styl i moda** (było odwrotnie). Seed, `docs/model-uslug.md` i testy mają jeszcze stare przypisanie — szczegóły w `docs/backlog.md`, sekcja „Czeka na Michała". Osobna sesja rozbudowała statyczny podgląd dla salonu (`preview/`, strona salonu + butik Agi, kanał podglądu `nouve` na Firebase Hosting); nie dotyka aplikacji, reguł ani funkcji.

## Gdzie jesteśmy
Sprint 2 (F1, rdzeń rezerwacji, do 2026-12-23) ma zrobione zadania 1–7; **zostało tylko zadanie 8 — wdrożenie na dev, zablokowane decyzjami Michała.** W emulatorze klientka przechodzi cały flow: katalog, wariant, osoba, termin, dane, ekran po rezerwacji, odwołanie i zmiana terminu po linku z tokenem. Strona serwera to silnik `packages/booking-core`, funkcje `createBooking`, `getBooking`, `cancelBooking`, `rescheduleBooking` i limity prób. Ostatni commit kodu to `8668a57`.

**W chmurze nic z tego nie działa poza funkcją `ping`.** Funkcje rezerwacji są w chmurze wyłączone flagą `BOOKING_FUNCTIONS_IN_CLOUD` (`functions/build.mjs`), bo wymagają Secret Managera. Hosting `bookingapp-dev` i `bookingapp-prod` serwuje aplikację z kwietnia, nowe reguły nie są wdrożone nigdzie, `npm run deploy:prod` jest celowo zablokowany do F4. `main` jest 28 commitów przed `origin/main` — cała praca istnieje tylko na tym komputerze.

**Flow nadaje się do pokazania salonowi, nie prawdziwym klientkom** (werdykt Stylistki QA): brakuje cen, telefonu salonu, potwierdzenia wizyty i treści informacji o danych.

## Decyzje czekające na Michała
1. **Push commitów na `origin/main`** — 28 lokalnych commitów bez kopii. Rekomendacja: wypchnąć od razu.
2. **Włączenie Secret Managera na `bookingapp-dev`** — bez tego funkcje rezerwacji nie wyjdą poza emulator.
3. **Wdrożenie nowej strony, reguł i danych salonu na `bookingapp-dev`** — zawsze razem. Rekomendacja: tak — zadanie 7 jest gotowe, to jedyna droga do testu z telefonu.
4. **App Check** — rejestracja aplikacji i klucza reCAPTCHA wymaga kliknięcia w konsoli Firebase.
5. **Alert budżetowy** na koncie rozliczeniowym — ustawić przed wdrożeniem funkcji.
6. **Nazwa prawna administratora danych i treść informacji o danych** — dziś strona informacji jest zaślepką, a tekst zgody jest tymczasowy.
7. **Dopisek przy polu uwagi o danych o zdrowiu** — tymczasowo: „Nie wpisuj tu informacji o zdrowiu ani alergiach — powiedz o nich w salonie."
8. **Odpowiedzi Kingi i Agi** na 20 pytań pierwszej tury i 21 pytań drugiej tury z `docs/model-uslug.md` (druga tura jest gotowa do wysłania), a także ceny usług i telefon salonu.
9. **Domena `ateliernouve.pl` i konto SMSAPI** — sprawy z długim terminem, potrzebne w F4.

10. **Potwierdzenie ryzyka niezweryfikowanego numeru telefonu do czasu SMS-ów w F4** — przyjęte tymczasowo przez sesję główną (opis w backlogu, „Znane ryzyka i długi").

Punkty 2–5 blokują zadanie 8. Punkty 6–8 blokują pokazanie flow prawdziwym klientkom, nie blokują pokazania go salonowi.

## Co przeczytać, w tej kolejności
1. `CLAUDE.md` — zasady twarde 1–11 i tabela agentów.
2. `docs/blueprint.md` — decyzje D1–D8, architektura (punkty 11–16 to ustalenia Sprintu 2), fazy, ryzyka.
3. `docs/backlog.md` — stan zadań Sprintu 2, „Znane ryzyka i długi", „Czeka na Michała".
4. `docs/brief-flow-rezerwacji.md` — brief Art Directora; punkt 12 zawiera decyzje po przeglądzie kroku terminu.
5. `docs/model-uslug.md` — kształt usług i dwie tury pytań do salonu (20 i 21 pytań).
6. `packages/shared-types/src/model/` — typy, ścieżki i kontrakty funkcji (`createBooking.ts`, `manageBooking.ts`).

## Jak uruchomić lokalnie całość
Wymagane: Node 24, Java 21, firebase-tools. Trzy terminale w katalogu repo:
```bash
npm install                 # aplikacja i packages/*
npm run functions:install   # functions jest poza workspaces, ma własny package-lock.json

npm run emulators           # terminal 1: buduje functions, potem Firestore 8080, Auth 9099, Functions 5001
npm run seed:emulator       # terminal 2: salony i konta testowe; pisze tylko do emulatorów
npm run dev:emulators       # terminal 3: Vite na porcie 5173 połączony z emulatorami
```
Strona salonu: `http://localhost:5173/b/atelier-nouve` (wygląd domyślny); `http://localhost:5173/b/milosz-mma` to motyw „cage". Link wizyty ma postać `/b/:tenantSlug/wizyta/:bookingId#t=<token>`. W emulatorze funkcje rezerwacji działają bez Secret Managera na stałym kluczu testowym z repo. Konta testowe personelu (tylko dla emulatora) są w `scripts/seed/seed-data.ts`.

Bramki przed commitem kodu: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:rules`, `npm run test:functions`, `npm run build`. Testy reguł i funkcji uruchamiają własny emulator z `firebase.test.json` na portach 18080 i 19099, więc nie kolidują z `npm run emulators`.

## Co robi następna sesja
1. Sprawdź `git status` i `git log`; dokumenty z zamknięcia sesji mogą być niescommitowane.
2. Domknij dwie otwarte bramki, bo nie zależą od Michała: ponowny przegląd `bc45e2b` przez Code Reviewera (przy okazji zaległe `b80c706` i `b7f2218`) oraz ocena zrzutów `popr-*` po `8668a57` przez Art Directora.
3. Po zgodach Michała na punkty 2–5: zadanie 8 według listy „Do zadania 8" z backlogu. Flagę trzeba ustawić w procesie wdrożenia, bo `firebase deploy` przebudowuje functions w `predeploy` bez niej: w PowerShell `$env:BOOKING_FUNCTIONS_IN_CLOUD = 'true'; npm run deploy:dev`. Najpierw sekret, potem wdrożenie; kolejność jest w komentarzu w `functions/build.mjs`.
4. Potem planowanie Sprintu 3: domknięcie F1 (pozycje „F1, część 2" z backlogu) i start F2 — panel Kingi i Agi. Bez zgód do 2026-12-23 zadanie 8 przechodzi na Sprint 3, a Sprint 2 zamyka się na emulatorze.
5. Gdy przyjdą odpowiedzi salonu: Backend aktualizuje dane w seedzie, Stylistka QA robi odbiór flow.

## Stan zweryfikowany 2026-12-12 na zamknięcie sesji
- `git status -sb` → `main...origin/main [ahead 28]`; ostatni commit `8668a57`; drzewo robocze czyste przed edycją dokumentów (sprawdzone przez PM).
- Bramki uruchomione przez sesję główną (PM nie powtarzał): na `8668a57` lint kod 0, typecheck kod 0, `npm test` 713 testów w 33 plikach, build bez błędów; na `bc45e2b` `test:rules` 263, `test:functions` 209, `functions:build` bez błędów.
- Frontend zgłasza 89 z 89 i 83 z 83 sprawdzeń Playwright oraz 39 z 39 dla poprawek; skrypty są poza repo.
- Functions: runtime `nodejs24`, `firebase-functions` 7 i `firebase-admin` 14, punkt wejścia `functions/lib/main.js`, uśpiony kod z kwietnia w `functions/legacy/`; skrypt `npm run functions:build:cloud` buduje z funkcjami rezerwacji (sprawdzone w plikach przez PM).
- App Check: stała `ENFORCE_APP_CHECK` w `functions/src/booking/callables.ts` ma wartość `false` (sprawdzone przez PM na `8668a57`).
- Chmura (informacja sesji głównej, PM nie sprawdzał ponownie): na `bookingapp-dev` wdrożony tylko `ping`, publiczny i bez App Check; hosting dev i prod serwuje aplikację z kwietnia.
- Code Reviewer: `6a69288` i `09c9c15` przejrzane, znaleziska naprawione; `bc45e2b` bez ponownego przeglądu.
- Art Director: części 2 i 3 zaakceptowane z poprawkami; `8668a57` jeszcze nieoglądany.
- Stylistka QA: „można pokazać salonowi po poprawkach tekstów (zrobione), nie dla prawdziwych klientek".

## Czego nie wiemy
- Czy funkcje callable odpowiadają przy wywołaniu z prawdziwej przeglądarki wobec chmury i czy wdrożenie z sekretem przechodzi — oba punkty to zadanie 8.
- Czy `rawRequest.ip` w chmurze to adres klientki — od tego zależy limit prób na adres.
- Jak flow działa na Safari iOS i z czytnikiem ekranu; jaki jest wynik Lighthouse. Paczka frontendu miała około 700 kB przy progu 500 kB.
- Czy bezpieczny margines dolny działa na iPhonie i czy plik .ics otwiera się w aplikacjach kalendarza.
- Jak flow zachowuje się przy prawdziwych błędach serwera — stany błędów sprawdzano na podstawionych odpowiedziach.
- Jak narzędzie Firebase zachowa się przy wdrożeniu bez flagi, gdy funkcje rezerwacji będą już w chmurze.
- Czy `ping` został ponownie wdrożony po aktualizacji `firebase-functions` i które podatności z `npm audit` dotyczą kodu wdrażanego — PM nie ma dowodu.
- Czy wyzwalacze Firestore v2 działają w `europe-central2` (potrzebne przed F4).
- Czasy i ceny usług, progi długości włosów, sobota, wyprzedzenie i termin odwołania — w seedzie wartości tymczasowe; odpowiedzi salonu jeszcze nie ma.

## Uwagi
- **Nie wdrażać samych reguł ani pełnego `firebase deploy` na żaden projekt** bez nowej aplikacji i danych — nowe reguły odcinają aplikację z kwietnia. `deploy:dev` nie jest zablokowany skryptem; wdrożenie na dev to zadanie 8 i decyzja Michała.
- **Nie ustawiać `BOOKING_FUNCTIONS_IN_CLOUD=true` przed zgodą na Secret Managera.** Narzędzie Firebase samo włącza API Secret Managera, gdy zobaczy funkcję z sekretem — także przy wdrażaniu jednej, niezwiązanej funkcji. Kolejność po zgodzie jest opisana w komentarzu w `functions/build.mjs`.
- Stały klucz testowy HMAC jest w repo celowo i służy tylko emulatorowi, seedowi i testom; nie wolno ustawić go jako sekretu w chmurze. Rotacja prawdziwego klucza zmienia identyfikatory klientek, a skryptu migracyjnego jeszcze nie ma.
- Skrypt seed pisze wyłącznie do emulatorów. Ładowanie danych na dev wymaga osobnej, jawnie potwierdzanej komendy — do napisania w zadaniu 8.
- Odwołanie i zmiana terminu działają dziś tylko po tokenie klientki. Ścieżka personelu z custom claims przechodzi do F2 razem z panelem.
- Do F4 nie ma SMS-ów ani e-maili: ekran po rezerwacji jest jedynym miejscem z linkiem do wizyty, numer telefonu nie jest weryfikowany, a salon nie dostaje żadnego powiadomienia o nowej rezerwacji.
- Teksty zależne od salonu są dziś w `src/lib/salonTexts.ts`, nie w dokumencie salonu; w `Model.Service` nie ma pola rodzaju wariantów, więc nagłówek kroku to „Wybierz opcję". Oba długi są w backlogu.
- Rekomendacje Stylistki QA (odwołanie do startu wizyty, limit 5 wizyt, starty co 30 minut i inne) są pytaniami do salonu, nie decyzjami — nie zmieniać danych ani reguł przed odpowiedzią.
- W repo nie ma i nie może być realnych danych klientek.
- `functions/legacy/` to kod uśpiony (Stripe, Resend, Kalendarz Google); kodu autoryzacji Kalendarza Google nie wolno włączyć w obecnej postaci. Uśpiony kod w `src/themes/cage/dormant/` zostaje na starych typach — zasada twarda 8.
- W repo bywa więcej niż jedna sesja naraz — przed edycją `docs/` sprawdź `git log` i przeczytaj plik ponownie. `docs/PLAN.md` i `docs/STATE.md` są historyczne.
