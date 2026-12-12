# HANDOFF — stan dla nowej instancji (2026-12-12, wieczór)

## Gdzie jesteśmy
Trwa Sprint 2 (F1, rdzeń rezerwacji, do 2026-12-23). **Strona serwera jest gotowa w emulatorze, flow klientki jest w części 3.** Zadania 1–6 są zrobione i scommitowane lokalnie: silnik terminów `packages/booking-core`, `firebase-functions` 7 i `firebase-admin` 14, funkcje `createBooking`, `getBooking`, `cancelBooking`, `rescheduleBooking` oraz limity prób. Zadanie 7 (Frontend Engineer) ma scommitowane części 1 i 2; część 3 leży niescommitowana w `src/`: poprawki Art Directora, formularz danych z wysłaniem rezerwacji, ekran po rezerwacji, zarządzanie wizytą i strona-zaślepka informacji o danych.

**W chmurze nic z tego nie działa poza funkcją `ping`.** Funkcje rezerwacji są w chmurze wyłączone flagą środowiskową `BOOKING_FUNCTIONS_IN_CLOUD` (`functions/build.mjs`), bo wymagają Secret Managera. Hosting `bookingapp-dev` i `bookingapp-prod` serwuje aplikację z kwietnia, nowe reguły nie są wdrożone nigdzie, `npm run deploy:prod` jest celowo zablokowany do F4. `main` jest 24 commity przed `origin/main` — cała praca istnieje tylko na tym komputerze.

## Decyzje czekające na Michała
1. **Push commitów na `origin/main`** — 24 lokalne commity bez kopii. Rekomendacja: wypchnąć od razu.
2. **Włączenie Secret Managera na `bookingapp-dev`** — bez tego funkcje rezerwacji nie wyjdą poza emulator.
3. **Wdrożenie nowej strony, reguł i danych salonu na `bookingapp-dev`** — zawsze razem. Rekomendacja: tak, po odbiorze zadania 7.
4. **App Check** — rejestracja aplikacji i klucza reCAPTCHA wymaga kliknięcia w konsoli Firebase.
5. **Alert budżetowy** na koncie rozliczeniowym — ustawić przed wdrożeniem funkcji.
6. **Nazwa prawna administratora danych i treść informacji o danych** — dziś strona informacji jest zaślepką.
7. **Dopisek przy polu uwagi o danych o zdrowiu** — tymczasowo: „Nie wpisuj tu informacji o zdrowiu ani alergiach — powiedz o nich w salonie."
8. **Odpowiedzi Kingi i Agi** na 20 pytań z `docs/model-uslug.md` oraz nowe pytania: zmiana terminu po upływie terminu bezpłatnego odwołania, konsultacja dla `przedluzanie-podciagniecie`, skrócenie katalogu treścią.
9. **Domena `ateliernouve.pl` i konto SMSAPI** — sprawy z długim terminem, potrzebne w F4.

Do potwierdzenia przy okazji: ryzyko niezweryfikowanego numeru telefonu do czasu SMS-ów w F4 (opis w backlogu, sekcja „Znane ryzyka i długi"). Punkty 2–5 blokują zadanie 8; punkty 6–7 blokują odbiór flow klientki.

## Co przeczytać, w tej kolejności
1. `CLAUDE.md` — zasady twarde 1–11 i tabela agentów. Uwaga: sekcja „Znane wady i długi" opisuje stan po Sprincie 1 i jest częściowo nieaktualna.
2. `docs/blueprint.md` — decyzje D1–D8, architektura (punkty 11–16 to ustalenia Sprintu 2), fazy, ryzyka.
3. `docs/backlog.md` — stan zadań Sprintu 2, „Znane ryzyka i długi", „Czeka na Michała".
4. `docs/brief-flow-rezerwacji.md` — brief Art Directora; punkt 12 zawiera decyzje po przeglądzie kroku terminu.
5. `docs/model-uslug.md` — kształt usług i 20 pytań do salonu.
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
1. Sprawdź `git status` i `git log`. Jeśli część 3 flow nadal jest niescommitowana, odbierz ją od Frontend Engineera według kryterium zadania 7: pełne `npm run lint`, `typecheck`, `npm test`, `npm run build`, zrzuty 375 px, przejście rezerwacji, zmiany i odwołania w emulatorze.
2. Odbierz werdykt Code Reviewera dla `09c9c15` (przegląd trwał 2026-12-12 wieczorem). Znaleziska blokujące idą przed wszystkim innym. Dopytaj, czy przegląd objął zaległe `b80c706` i `b7f2218`.
3. Zleć Art Directorowi zrzuty części 3 (formularz, ekran po rezerwacji, zarządzanie wizytą), a Stylistce QA przebieg i język flow. Odbiór zależny od odpowiedzi salonu zostaje otwarty.
4. Jeśli Michał odpowiedział na punkty 2–5: zleć zadanie 8 z listą „Do zadania 8" z backlogu. Bez odpowiedzi do 2026-12-23 zadanie 8 przechodzi na Sprint 3, a sprint zamyka się na emulatorze.
5. Po scommitowaniu części 3 można zlecić przeniesienie pomocników z `src/lib/slotCalendar.ts` do `booking-core` (pozycja w „Następne w kolejce").

## Stan zweryfikowany 2026-12-12 wieczorem
- `git status -sb` → `main...origin/main [ahead 24]`; ostatni commit `09c9c15`; w drzewie roboczym niescommitowane zmiany Frontendu w `src/` i dokumenty w `docs/` (sprawdzone przez PM).
- Bramki strony serwera na `09c9c15`, uruchomione przez sesję główną (PM nie powtarzał): `test:rules` 263, `test:functions` 199, testy jednostkowe functions i packages 461, `functions:build` bez błędów. Pełne `npm test` i `npm run build` będą powtórzone po części 3 flow.
- Functions: runtime `nodejs24`, `firebase-functions` 7 i `firebase-admin` 14, punkt wejścia `functions/lib/main.js`, uśpiony kod z kwietnia w `functions/legacy/` (sprawdzone w plikach przez PM).
- App Check: stała `ENFORCE_APP_CHECK` w `functions/src/booking/callables.ts` ma wartość `false`.
- Chmura (informacja sesji głównej, PM nie sprawdzał ponownie): na `bookingapp-dev` wdrożony tylko `ping`, publiczny i bez App Check; hosting dev i prod serwuje aplikację z kwietnia.
- Code Reviewer: `6a69288` i silnik — „można budować dalej", token wyliczany zaakceptowany, W1–W6 naprawione w `09c9c15`.
- Art Director: krok terminu zaakceptowany z pięcioma poprawkami, w realizacji.

## Czego nie wiemy
- Czy funkcje callable odpowiadają przy wywołaniu z prawdziwej przeglądarki wobec chmury i czy wdrożenie z sekretem przechodzi — oba punkty to zadanie 8.
- Czy `rawRequest.ip` w chmurze to adres klientki — od tego zależy limit prób na adres.
- Jak flow działa na Safari iOS i z czytnikiem ekranu; jaki jest wynik Lighthouse. Paczka frontendu ma około 700 kB przy progu 500 kB.
- Czy `ping` został ponownie wdrożony po aktualizacji `firebase-functions` i które podatności z `npm audit` dotyczą kodu wdrażanego — PM nie ma dowodu.
- Czy wyzwalacze Firestore v2 działają w `europe-central2` (potrzebne przed F4).
- Czasy i ceny usług, progi długości włosów, sobota, wyprzedzenie i termin odwołania — w seedzie wartości tymczasowe; odpowiedzi salonu jeszcze nie ma.

## Uwagi
- **Nie wdrażać samych reguł ani pełnego `firebase deploy` na żaden projekt** bez nowej aplikacji i danych — nowe reguły odcinają aplikację z kwietnia. `deploy:dev` nie jest zablokowany skryptem; wdrożenie na dev to zadanie 8 i decyzja Michała.
- **Nie ustawiać `BOOKING_FUNCTIONS_IN_CLOUD=true` przed zgodą na Secret Managera.** Narzędzie Firebase samo włącza API Secret Managera, gdy zobaczy funkcję z sekretem — także przy wdrażaniu jednej, niezwiązanej funkcji. Kolejność po zgodzie jest opisana w komentarzu w `functions/build.mjs`.
- Stały klucz testowy HMAC jest w repo celowo i służy tylko emulatorowi, seedowi i testom; nie wolno ustawić go jako sekretu w chmurze. Rotacja prawdziwego klucza zmienia identyfikatory klientek, a skryptu migracyjnego jeszcze nie ma.
- Skrypt seed pisze wyłącznie do emulatorów. Ładowanie danych na dev wymaga osobnej, jawnie potwierdzanej komendy — do napisania w zadaniu 8.
- Odwołanie i zmiana terminu działają dziś tylko po tokenie klientki. Ścieżka personelu z custom claims przechodzi do F2 razem z panelem.
- Do F4 nie ma SMS-ów ani e-maili: ekran po rezerwacji jest jedynym miejscem z linkiem do wizyty, a numer telefonu nie jest weryfikowany.
- W repo nie ma i nie może być realnych danych klientek.
- `functions/legacy/` to kod uśpiony (Stripe, Resend, Kalendarz Google); kodu autoryzacji Kalendarza Google nie wolno włączyć w obecnej postaci. Uśpiony kod w `src/themes/cage/dormant/` zostaje na starych typach — zasada twarda 8.
- W repo bywa więcej niż jedna sesja naraz — przed edycją `docs/` sprawdź `git log` i przeczytaj plik ponownie. `docs/PLAN.md` i `docs/STATE.md` są historyczne.
