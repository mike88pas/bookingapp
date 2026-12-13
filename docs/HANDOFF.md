# HANDOFF — stan dla nowej instancji (2026-12-13, po wdrożeniu Sprintu 2 na dev)

## KOREKTA RÓL 2026-12-13 — zrobione
Michał poprawił: **Kinga = fryzjerstwo, Aga = styl i moda** (było odwrotnie). Korekta jest wprowadzona wszędzie: `docs/salon-atelier-nouve.md` i podgląd w `3f7ad96`; seed, testy, `docs/model-uslug.md`, `docs/blueprint.md`, `CLAUDE.md` i `.claude/agents/art-director.md` w `9cb8d8e`; dane na `bookingapp-dev` załadowano już z poprawnym przypisaniem. Osobna sesja rozbudowała statyczny podgląd dla salonu (`preview/`, strona salonu + butik Agi w `preview/nouve/butik/`, kanał podglądu `nouve` na Firebase Hosting); nie dotyka aplikacji, reguł ani funkcji. Butik Agi (vintage & premium, stacjonarnie i online) jest poza zakresem v1 rezerwacji. Lista pytań dla salonu z poprawnymi rolami: `docs/lista-dla-salonu.md`.

## PODGLĄD DLA SALONU I DANE Z BOOKSY — przekazane 2026-12-13
Sesja budująca statyczny podgląd została zamknięta; dalej prowadzi go ta instancja. **Komplet wytycznych: `preview/README.md`.** Najważniejsze: (1) w `docs/booksy-profil.md` jest prawdziwy cennik salonu (32 usługi z czasem i ceną) i prawdziwe godziny otwarcia — dane startowe aplikacji mają jeszcze usługi przykładowe i stare godziny; (2) podgląd wgrywa się osobnym poleceniem z `preview/`, które nie dotyka funkcji ani reguł; (3) Michał dorzuca zdjęcia z OpenArt do `Downloads` — instrukcja wstawiania w `preview/README.md`; (4) commity podglądu od `65b6e6c` są lokalne, do wypchnięcia.

## Gdzie jesteśmy
**Sprint 2 (F1, rdzeń rezerwacji, do 2026-12-23) jest wdrożony na `bookingapp-dev` i rezerwacja działa w chmurze** (2026-12-13). Na dev są: nowe reguły Firestore, indeksy, pięć funkcji w `europe-central2` na Node 24 (`ping`, `createBooking`, `getBooking`, `cancelBooking`, `rescheduleBooking`), hosting z nową aplikacją i dane obu salonów (43 dokumenty). Adres: `https://bookingapp-dev.web.app/b/atelier-nouve` i `/b/milosz-mma`. Wszystko jest wypchnięte: `main` = `origin/main`, ostatni commit `9cb8d8e`.

**Zadanie 8 jest w toku, nie zamknięte.** Rezerwację, ponowienie, kolizję, odczyt, zmianę terminu i odwołanie sprawdzono wobec żywych funkcji **przez HTTP**, a stronę w Chromium 375 px tylko w zakresie odczytu (katalog, krok terminu, strona MMA). Brakuje trzech kryteriów: rezerwacji kliknięciami z prawdziwego telefonu, werdyktu Site QA i App Check (wyłączony, czeka na Michała).

**`bookingapp-prod` jest bez zmian:** aplikacja z kwietnia, `npm run deploy:prod` celowo zablokowany do F4.

**Flow nadaje się do pokazania salonowi, nie prawdziwym klientkom** (werdykt Stylistki QA): brakuje cen, telefonu salonu, potwierdzenia wizyty i treści informacji o danych.

**Nowe ryzyko:** baza Firestore w `bookingapp-dev` i `bookingapp-prod` leży w `nam5` (USA), nie w UE. Dla dev nie blokuje; przed prawdziwymi klientkami baza prod musi powstać na nowo w UE (lokalizacji istniejącej bazy nie da się zmienić).

## Decyzje czekające na Michała
1. **App Check na `bookingapp-dev`** — rejestracja aplikacji i klucza reCAPTCHA wymaga kliknięcia w konsoli Firebase. Dziś funkcje rezerwacji są publiczne bez App Check; chronią je tylko limity prób.
2. **Alert budżetowy** na koncie rozliczeniowym — nadal nieustawiony, a funkcje publiczne już działają. Rekomendacja: ustawić od razu.
3. **Test z prawdziwego telefonu** na `https://bookingapp-dev.web.app/b/atelier-nouve` — rezerwacja, zmiana terminu i odwołanie kliknięciami, wyłącznie na danych fikcyjnych (najlepiej iPhone z Safari).
4. **Lokalizacja bazy prod** — baza w `nam5` (USA); przed F4 trzeba utworzyć bazę prod w UE. Rekomendacja: tak, razem z włączeniem planu Blaze na prod — dane klientek nie powinny leżeć poza UE.
5. **Nazwa prawna administratora danych i treść informacji o danych** — dziś strona informacji jest zaślepką, a tekst zgody jest tymczasowy.
6. **Dopisek przy polu uwagi o danych o zdrowiu** — tymczasowo: „Nie wpisuj tu informacji o zdrowiu ani alergiach — powiedz o nich w salonie."
7. **Odpowiedzi Kingi i Agi** na 20 pytań pierwszej tury i 21 pytań drugiej tury z `docs/model-uslug.md`, a także ceny usług i telefon salonu. Druga tura ma już poprawne imiona; Michał dostał poprawioną wiadomość 2026-12-13 i przyśle odpowiedzi.
8. **Domena `ateliernouve.pl` i konto SMSAPI** — sprawy z długim terminem, potrzebne w F4.
9. **Potwierdzenie ryzyka niezweryfikowanego numeru telefonu do czasu SMS-ów w F4** — przyjęte tymczasowo przez sesję główną (opis w backlogu, „Znane ryzyka i długi").

Punkty 1 i 3 blokują zamknięcie zadania 8. Punkty 5–7 blokują pokazanie flow prawdziwym klientkom, nie blokują pokazania go salonowi. Punkt 4 blokuje start produkcyjny (F4).

Załatwione 2026-12-13: wypchnięcie commitów na `origin/main`, Secret Manager na dev z sekretem `BOOKING_HMAC_KEY`, wdrożenie strony, reguł i danych na dev.

## Co przeczytać, w tej kolejności
1. `CLAUDE.md` — zasady twarde 1–11, tabela agentów, tabela faz i „Znane wady i długi" (sesja główna aktualizuje je 2026-12-13 do stanu po wdrożeniu; w chwili pisania zmiana była niescommitowana).
2. `docs/blueprint.md` — decyzje D1–D8, architektura (punkty 11–16 to ustalenia Sprintu 2), fazy, ryzyka.
3. `docs/backlog.md` — stan zadań Sprintu 2, „Znane ryzyka i długi", „Czeka na Michała", Dziennik z komendami wdrożenia.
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

## Jak wdrażać na dev (od 2026-12-13)
```bash
npm run build                                           # hosting NIE ma predeploy — bez tego pójdzie stara zawartość dist/
BOOKING_FUNCTIONS_IN_CLOUD=true npm run deploy:dev      # bash
# PowerShell: $env:BOOKING_FUNCTIONS_IN_CLOUD = 'true'; npm run deploy:dev
```
- **Każde wdrożenie bez flagi `BOOKING_FUNCTIONS_IN_CLOUD=true` zaproponuje usunięcie funkcji rezerwacji, a z `--force` je usunie.** Nie używać `--force` bez decyzji (usuwa też stare indeksy).
- Dane salonów na dev: `npm run seed:dev` robi próbę na sucho, zapis dopiero z `-- --apply`. Skrypt nadpisuje istniejące dokumenty.
- Po wdrożeniu zawsze: `curl` 200 dla `/b/atelier-nouve` i `/b/milosz-mma` oraz testowa rezerwacja na danych fikcyjnych, z usunięciem rekordów po teście.
- **Wartości sekretu `BOOKING_HMAC_KEY` nie wolno zmieniać bez planu migracji** — zmiana klucza zmienia identyfikatory kart klientek, a skryptu migracyjnego nie ma.

## Co robi następna sesja
1. Sprawdź `git status` i `git log`; dokumenty z tej aktualizacji (`docs/backlog.md`, `docs/HANDOFF.md`) i zmiana sesji głównej w `CLAUDE.md` mogą być niescommitowane.
2. Domknij otwarte bramki, bo nie zależą od Michała: ponowny przegląd `bc45e2b` przez Code Reviewera (przy okazji zaległe `b80c706` i `b7f2218`), przegląd kodu `seed:dev` z `4fd122c` (skrypt pisze do bazy w chmurze) oraz ocena zrzutów `popr-*` po `8668a57` przez Art Directora.
3. Zleć Site QA kontrolę żywego adresu dev (widok telefonu, dostępność, Lighthouse, dane osobowe, przejście rezerwacji kliknięciami) — werdykt jest kryterium zadania 8.
4. Zadanie 8 zamyka się po: teście z prawdziwego telefonu, werdykcie Site QA i włączeniu App Check. Jeśli App Check nie będzie włączony do 2026-12-23, ta część przechodzi na Sprint 3.
5. Drobne zadania po wdrożeniu (w backlogu, „F1, część 2"): sprzątanie pięciu starych indeksów i starych kolekcji z kwietnia, sprawdzenie adresu IP w limicie prób, potwierdzenie działania TTL, `predeploy` albo skrypt wdrożenia z flagą, rozpoznanie przeniesienia bazy prod do UE.
6. Potem planowanie Sprintu 3: domknięcie F1 (pozycje „F1, część 2" z backlogu) i start F2 — panel Kingi i Agi.
7. Gdy przyjdą odpowiedzi salonu: Backend aktualizuje dane w seedzie (i ładuje je na dev przez `seed:dev`), Stylistka QA robi odbiór flow.

## Stan zweryfikowany 2026-12-13
Sprawdzone przez PM (tylko odczyt):
- `git rev-parse main origin/main` → oba `9cb8d8e` (lokalny wskaźnik zdalnej gałęzi, bez `git fetch`); `git status --short` puste przed edycją dokumentów.
- `curl` → 200 dla `https://bookingapp-dev.web.app/`, `/b/atelier-nouve`, `/b/milosz-mma`.
- W plikach: `ENFORCE_APP_CHECK = false` w `functions/src/booking/callables.ts`; skrypt `seed:dev` w `package.json`; w `firebase.json` `predeploy` jest tylko przy functions; w `firestore.rules` nie ma reguły zezwalającej na stare kolekcje główne.

Sprawdzone przez sesję główną (PM nie powtarzał; komendy w Dzienniku backlogu):
- Bramki przed commitem: lint kod 0, typecheck kod 0, `npm test` 34 pliki / 746 testów, build kod 0, `functions:build` kod 0, `test:rules` 263, `test:functions` 5 plików / 214.
- Secret Manager włączony na `bookingapp-dev`; sekret `BOOKING_HMAC_KEY` w wersji 1; CLI samo nadało kontu funkcji dostęp do sekretu.
- Dane: `npm run seed:dev -- --apply` zapisał 43 dokumenty (`atelier-nouve` 35, `milosz-mma` 8), odczyt kontrolny zgodny. Nadpisany jeden dokument `tenants/milosz-mma` (stary model); kopia sprzed nadpisania jest poza repo, w katalogu tymczasowym sesji. Stare kolekcje główne z kwietnia (`availability`, `services`, `trainers`) nietknięte.
- Wdrożenie `BOOKING_FUNCTIONS_IN_CLOUD=true npm run deploy:dev -- --non-interactive`, kod 0: reguły, indeksy (TTL na `rateLimits.expiresAt` w stanie „CREATING"), pięć funkcji, hosting. Pięć starych indeksów złożonych z kwietnia zostało na dev.
- Rezerwacja przez HTTP wobec żywych funkcji z nagłówkiem Origin strony dev (dane fikcyjne): utworzenie 200, ponowienie z tym samym kluczem zwraca tę samą rezerwację, druga rezerwacja terminu odrzucona `slot_unavailable/collision`, odczyt 200, zły token 404 `booking_not_found`, zmiana terminu 200, odwołanie 200, dokument dnia po odwołaniu z pustą listą zajętości. Rekordy testowe usunięte.
- Reguły na żywo: odczyt bez logowania `rateLimits`, `clients`, `bookings` daje 403; salon, usługi i dokumenty dni 200. Logi funkcji bez imienia i telefonu. Liczniki prób powstają.
- Chromium 375 px na żywym adresie: katalog Nouvé, krok terminu u Kingi (podcięcie grzywki) i u Agi (analiza kolorystyczna), strona MMA — z danych z chmury. Zrzuty: `C:\Users\mikep\Downloads\bookingapp-zrzuty-2026-12-12\dev-live\`.

Bramki przeglądów (bez zmian od 2026-12-12):
- Code Reviewer: `6a69288` i `09c9c15` przejrzane, znaleziska naprawione; `bc45e2b` bez ponownego przeglądu; `seed:dev` bez przeglądu.
- Art Director: części 2 i 3 zaakceptowane z poprawkami; `8668a57` (zrzuty `popr-*`) jeszcze nieoglądany.
- Stylistka QA: „można pokazać salonowi po poprawkach tekstów (zrobione), nie dla prawdziwych klientek".
- Site QA: żadnego werdyktu.

## Czego nie wiemy
- Czy formularz rezerwacji przechodzi kliknięciami w przeglądarce na żywym adresie — rezerwację testowano tylko przez HTTP, więc wywołanie przez SDK z przeglądarki wobec chmury nadal nie ma dowodu.
- Jak strona działa na prawdziwym telefonie i w Safari iOS, z czytnikiem ekranu; jaki jest wynik Lighthouse. Paczka frontendu miała około 700 kB przy progu 500 kB.
- Czy limit prób na adres widzi prawdziwy adres IP klientki — identyfikatory liczników są skrótami, nie da się tego odczytać z bazy.
- Czy TTL faktycznie kasuje liczniki prób (indeks był w stanie „CREATING").
- Czy bezpieczny margines dolny działa na iPhonie i czy plik .ics otwiera się w aplikacjach kalendarza.
- Jak strona reaguje na prawdziwe błędy serwera — funkcje zwracają poprawne kody przez HTTP, ale stany błędów w przeglądarce sprawdzano na podstawionych odpowiedziach.
- Które podatności z `npm audit` dotyczą kodu wdrażanego — PM nie ma listy.
- Czy wyzwalacze Firestore v2 działają w `europe-central2` (potrzebne przed F4), zwłaszcza przy bazie w `nam5`.
- Jak najprościej przenieść bazę prod do UE (nowa baza w projekcie czy nowy projekt) — do rozpoznania.
- Czasy i ceny usług, progi długości włosów, sobota, wyprzedzenie i termin odwołania — w danych wartości tymczasowe; odpowiedzi salonu jeszcze nie ma.

## Uwagi
- **Reguły, aplikację i dane salonu wdraża się razem, nigdy osobno** — na dev i w przyszłości na prod. Na prod nie wdrażać niczego do F4: nowe reguły odcięłyby aplikację z kwietnia, a baza prod leży w USA.
- **Na dev nie mogą trafić realne dane klientek** — baza jest w USA, App Check wyłączony, numer telefonu nieweryfikowany. Testy tylko na danych fikcyjnych, z usunięciem rekordów po teście.
- Stały klucz testowy HMAC jest w repo celowo i służy tylko emulatorowi, seedowi i testom; nie wolno ustawić go jako sekretu w chmurze. Prawdziwy klucz na dev to sekret `BOOKING_HMAC_KEY` w wersji 1 — bez zmian wartości, dopóki nie ma skryptu migracyjnego.
- `npm run seed:emulator` pisze wyłącznie do emulatorów; `npm run seed:dev` pisze do `bookingapp-dev` dopiero z `--apply`.
- Kopia dokumentu `tenants/milosz-mma` sprzed nadpisania leży w katalogu tymczasowym sesji głównej, poza repo — katalog może zniknąć.
- Odwołanie i zmiana terminu działają dziś tylko po tokenie klientki. Ścieżka personelu z custom claims przechodzi do F2 razem z panelem.
- Do F4 nie ma SMS-ów ani e-maili: ekran po rezerwacji jest jedynym miejscem z linkiem do wizyty, numer telefonu nie jest weryfikowany, a salon nie dostaje żadnego powiadomienia o nowej rezerwacji.
- Teksty zależne od salonu są dziś w `src/lib/salonTexts.ts`, nie w dokumencie salonu; w `Model.Service` nie ma pola rodzaju wariantów, więc nagłówek kroku to „Wybierz opcję". Oba długi są w backlogu.
- Rekomendacje Stylistki QA (odwołanie do startu wizyty, limit 5 wizyt, starty co 30 minut i inne) są pytaniami do salonu, nie decyzjami — nie zmieniać danych ani reguł przed odpowiedzią.
- W repo nie ma i nie może być realnych danych klientek.
- `functions/legacy/` to kod uśpiony (Stripe, Resend, Kalendarz Google); kodu autoryzacji Kalendarza Google nie wolno włączyć w obecnej postaci. Uśpiony kod w `src/themes/cage/dormant/` zostaje na starych typach — zasada twarda 8.
- W repo bywa więcej niż jedna sesja naraz — przed edycją `docs/` sprawdź `git log` i przeczytaj plik ponownie. `docs/PLAN.md` i `docs/STATE.md` są historyczne.
