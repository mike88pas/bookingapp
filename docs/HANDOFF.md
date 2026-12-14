# HANDOFF — stan dla nowej instancji (2026-12-14, prawdziwa oferta Atelier Nouvé na dev)

## STAN NA KONIEC SESJI 2026-12-14 — zacznij tutaj
Sesja zamknięta przez Michała. **Michał wróci z nowymi wytycznymi od Agi i Kingi** — nie zaczynaj nowej pracy przed ich przeczytaniem; wpisz je do `docs/model-uslug.md` (kolejna sekcja odpowiedzi) i dopiero potem zmieniaj dane (`scripts/seed/seed-data.ts`, `npm run seed:dev`).

- Repo: drzewo czyste, `main` = `origin/main` = `bf19cff`. Na `bookingapp-dev` jest wersja z `c90d5ed` (aplikacja, funkcje, dane); późniejsze commity dotyczą tylko dokumentów i podglądu.
- Podgląd dla salonu (`https://bookingapp-dev--nouve-kh9azsgr.web.app`, kanał `nouve`, wygasa 2027-01-13): od 2026-12-14 prawdziwe zdjęcia z Booksy w sekcjach Fryzjerstwo, Styl & Moda, „Przymierz na miejscu" i 8 kolaży „przed i po". **Baner strony salonu zostaje wygenerowany** — Michał odrzucił prawdziwe zdjęcie (słabo wyglądało, 353 kB). Szczegóły i lista odrzuconych zdjęć: `preview/README.md`.
- Podgląd pokazuje jeszcze stare godziny z Booksy (10–18), aplikacja nowe z odpowiedzi salonu. Do poprawienia w podglądzie po potwierdzeniu godzin.
- Wycena dla salonu (rekomendacja przekazana Michałowi, bez jego decyzji): abonament ok. 150 zł netto miesięcznie z limitem SMS-ów, wdrożenie ok. 1500 zł, umowa z powierzeniem danych. Nic nie zostało salonowi wysłane.
- Czeka na potwierdzenie u salonu: godziny (także Agi), trzy zaokrąglone czasy (konsultacja 15, „Mycie + Stylizacja" 45, „Hair & Head Spa" 90 min), cena „Metamorfozy Atelier Premium", limit 10 wizyt na numer, zgody na zdjęcia wnętrz i kolaże.

## KOREKTA RÓL 2026-12-13 — zrobione
Michał poprawił: **Kinga = fryzjerstwo, Aga = styl i moda** (było odwrotnie). Korekta jest wprowadzona wszędzie: `docs/salon-atelier-nouve.md` i podgląd w `3f7ad96`; seed, testy, `docs/model-uslug.md`, `docs/blueprint.md`, `CLAUDE.md` i `.claude/agents/art-director.md` w `9cb8d8e`; dane na `bookingapp-dev` załadowano już z poprawnym przypisaniem. Osobna sesja rozbudowała statyczny podgląd dla salonu (`preview/`, strona salonu + butik Agi w `preview/nouve/butik/`, kanał podglądu `nouve` na Firebase Hosting); nie dotyka aplikacji, reguł ani funkcji. Butik Agi (vintage & premium, stacjonarnie i online) jest poza zakresem v1 rezerwacji. Lista pytań dla salonu z poprawnymi rolami: `docs/lista-dla-salonu.md`.

## PODGLĄD DLA SALONU I DANE Z BOOKSY — przekazane 2026-12-13
Sesja budująca statyczny podgląd jest zamknięta — ta instancja jest jedyna i prowadzi także podgląd; commity podglądu i `docs/booksy-profil.md` są wypchnięte. **Komplet wytycznych: `preview/README.md`.** Najważniejsze: (1) `docs/booksy-profil.md` to źródło cen i czasów 32 usług w danych aplikacji (od `b199342`); godziny w danych pochodzą z odpowiedzi salonu i różnią się od Booksy; (2) podgląd wgrywa się osobnym poleceniem z `preview/`, które nie dotyka funkcji ani reguł; (3) Michał dorzuca zdjęcia z OpenArt do `Downloads` — instrukcja wstawiania w `preview/README.md`.

## Gdzie jesteśmy
**Na `bookingapp-dev` działa prawdziwa oferta Atelier Nouvé** (2026-12-14): 32 usługi w 8 kategoriach z cenami i czasem z Booksy, w tym jedna kategoria „Styl i wizerunek" dla Agi; każda usługa ma jeden wariant i jeden segment pracy, wszystkie rezerwuje się od ręki. Godziny z odpowiedzi salonu: wt. i śr. 8–18; pon., czw., pt. 8–16; sob. 8–13. Reguły: kalendarz na 180 dni, odwołanie i zmiana do początku wizyty, limit 10 wizyt na numer (bezpiecznik). Flow pokazuje ceny stałe, „od" i „Bezpłatnie" oraz blok „Dobrze wiedzieć" (gotówka albo BLIK, spóźnienie do 10 minut, parking przy ul. Legionów). Odpowiedzi salonu: `docs/model-uslug.md`, sekcja „Odpowiedzi salonu na drugą turę (2026-12-14)".

Na dev są: reguły Firestore, indeksy, pięć funkcji w `europe-central2` na Node 24 (`ping`, `createBooking`, `getBooking`, `cancelBooking`, `rescheduleBooking`), hosting i dane obu salonów (53 dokumenty: `atelier-nouve` 45, `milosz-mma` 8). Adres: `https://bookingapp-dev.web.app/b/atelier-nouve` i `/b/milosz-mma`. Wszystko jest wypchnięte: `main` = `origin/main` = `bf19cff` (stan z końca sesji 2026-12-14). Sprint 2 (F1, część 1) trwa do 2026-12-23.

**Zadanie 8 jest w toku, nie zamknięte.** Pełny cykl rezerwacji sprawdzono wobec żywych funkcji **przez HTTP** (2026-12-13 i ponownie 2026-12-14), a stronę w Chromium 375 px na żywym adresie tylko w zakresie odczytu. Frontend Engineer przeszedł kliknięciami trzy rezerwacje i odwołania, ale w emulatorze. Brakuje trzech kryteriów: rezerwacji kliknięciami z prawdziwego telefonu, werdyktu Site QA i App Check (wyłączony, czeka na Michała).

**`bookingapp-prod` jest bez zmian:** aplikacja z kwietnia, `npm run deploy:prod` celowo zablokowany do F4.

**Flow nadal nie jest dla prawdziwych klientek.** Ceny już są; brakuje numeru telefonu salonu, potwierdzenia godzin przez salon (różnią się od Booksy, godziny Agi skopiowane z salonu), potwierdzenia wizyty (F4), treści informacji o danych oraz oceny nowego katalogu i tekstów przez Stylistkę QA. Pełna lista odstępstw w danych: backlog, „Odstępstwa w danych salonu i rzeczy do potwierdzenia".

**Nowe ryzyko:** baza Firestore w `bookingapp-dev` i `bookingapp-prod` leży w `nam5` (USA), nie w UE. Dla dev nie blokuje; przed prawdziwymi klientkami baza prod musi powstać na nowo w UE (lokalizacji istniejącej bazy nie da się zmienić).

## Decyzje czekające na Michała
1. **App Check na `bookingapp-dev`** — rejestracja aplikacji i klucza reCAPTCHA wymaga kliknięcia w konsoli Firebase. Dziś funkcje rezerwacji są publiczne bez App Check; chronią je tylko limity prób.
2. **Alert budżetowy** na koncie rozliczeniowym — nadal nieustawiony, a funkcje publiczne już działają. Rekomendacja: ustawić od razu.
3. **Test z prawdziwego telefonu** na `https://bookingapp-dev.web.app/b/atelier-nouve` — rezerwacja, zmiana terminu i odwołanie kliknięciami, wyłącznie na danych fikcyjnych (najlepiej iPhone z Safari).
4. **Lokalizacja bazy prod** — baza w `nam5` (USA); przed F4 trzeba utworzyć bazę prod w UE. Rekomendacja: tak, razem z włączeniem planu Blaze na prod — dane klientek nie powinny leżeć poza UE.
5. **Nazwa prawna administratora danych i treść informacji o danych** — dziś strona informacji jest zaślepką, a tekst zgody jest tymczasowy.
6. **Dopisek przy polu uwagi o danych o zdrowiu** — tymczasowo: „Nie wpisuj tu informacji o zdrowiu ani alergiach — powiedz o nich w salonie."
7. **Od salonu nadal brakuje** (odpowiedzi na drugą turę przyszły 2026-12-14, ceny wzięte z Booksy): numeru telefonu do SMS-ów, potwierdzenia godzin (także Agi), własnych czasów wizyt (Kinga zapowiedziała), opisów usług, listy dodatków, voucherów.
8. **Domena `ateliernouve.pl` i konto SMSAPI** — sprawy z długim terminem, potrzebne w F4.
9. **Potwierdzenie ryzyka niezweryfikowanego numeru telefonu do czasu SMS-ów w F4** — przyjęte tymczasowo przez sesję główną (opis w backlogu, „Znane ryzyka i długi").

Punkty 1 i 3 blokują zamknięcie zadania 8. Punkty 5–7 blokują pokazanie flow prawdziwym klientkom, nie blokują pokazania go salonowi. Punkt 4 blokuje start produkcyjny (F4).

Załatwione 2026-12-13: wypchnięcie commitów na `origin/main`, Secret Manager na dev z sekretem `BOOKING_HMAC_KEY`, wdrożenie strony, reguł i danych na dev. Załatwione 2026-12-14: odpowiedzi salonu na drugą turę, ceny usług, wypchnięcie commitów podglądu.

## Co przeczytać, w tej kolejności
1. `CLAUDE.md` — zasady twarde 1–11, tabela agentów, tabela faz i „Znane wady i długi".
2. `docs/blueprint.md` — decyzje D1–D8, architektura (punkty 11–16 to ustalenia Sprintu 2), fazy, ryzyka.
3. `docs/backlog.md` — stan zadań Sprintu 2, „Znane ryzyka i długi", „Czeka na Michała", Dziennik z komendami wdrożenia.
4. `docs/brief-flow-rezerwacji.md` — brief Art Directora; punkt 12 zawiera decyzje po przeglądzie kroku terminu.
5. `docs/model-uslug.md` — kształt usług, dwie tury pytań do salonu i odpowiedzi na drugą turę (2026-12-14); `docs/booksy-profil.md` — cennik i czasy z Booksy.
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
- Dane salonów na dev: `npm run seed:dev` robi próbę na sucho, zapis dopiero z `-- --apply`. Skrypt nadpisuje istniejące dokumenty, ale sam niczego nie usuwa.
- **Po zmianie katalogu usług: `npm run seed:dev -- --prune`** (próba na sucho z listą dokumentów do usunięcia), potem `npm run seed:dev -- --apply --prune`. `--prune` usuwa wyłącznie kategorie i usługi, których nie ma w seedzie, i ma bezpiecznik rezerwacji. Kodu `--prune` nie przejrzał jeszcze Code Reviewer — zawsze najpierw próba na sucho i przeczytanie listy.
- Po wdrożeniu zawsze: `curl` 200 dla `/b/atelier-nouve` i `/b/milosz-mma` oraz testowa rezerwacja na danych fikcyjnych, z usunięciem rekordów po teście.
- **Wartości sekretu `BOOKING_HMAC_KEY` nie wolno zmieniać bez planu migracji** — zmiana klucza zmienia identyfikatory kart klientek, a skryptu migracyjnego nie ma.

## Co robi następna sesja
1. Sprawdź `git status` i `git log`; dokumenty z tej aktualizacji (`docs/backlog.md`, `docs/HANDOFF.md`) mogą być niescommitowane.
2. Domknij otwarte bramki, bo nie zależą od Michała: ponowny przegląd `bc45e2b` przez Code Reviewera (przy okazji zaległe `b80c706` i `b7f2218`), przegląd kodu `seed:dev` z `4fd122c` i `b199342` (skrypt pisze do bazy w chmurze i usuwa przez `--prune`), ocena przez Art Directora zrzutów `popr-*` oraz `06-cena-od-dane.png` i `04-analiza-po-rezerwacji.png` (katalog `odpowiedzi-salonu`), ocena nowego katalogu i tekstów przez Stylistkę QA.
3. Zleć Site QA kontrolę żywego adresu dev (widok telefonu, dostępność, Lighthouse, dane osobowe, przejście rezerwacji kliknięciami) — werdykt jest kryterium zadania 8.
4. Zadanie 8 zamyka się po: teście z prawdziwego telefonu, werdykcie Site QA i włączeniu App Check. Jeśli App Check nie będzie włączony do 2026-12-23, ta część przechodzi na Sprint 3.
5. Drobne zadania po wdrożeniu (w backlogu, „F1, część 2"): sprzątanie pięciu starych indeksów i starych kolekcji z kwietnia, sprawdzenie adresu IP w limicie prób, potwierdzenie działania TTL, `predeploy` albo skrypt wdrożenia z flagą, rozpoznanie przeniesienia bazy prod do UE.
6. Potem planowanie Sprintu 3: domknięcie F1 (pozycje „F1, część 2" z backlogu) i start F2 — panel Kingi i Agi.
7. Nowe pozycje z odpowiedzi salonu (backlog, „F1, część 2"): skok o miesiąc w kalendarzu terminów (najpierw Art Director), podpowiedź o dodatkach tylko przy usługach fryzjerskich, wybór dodatków po liście od salonu i decyzji Michała. Do F2: blokada rezerwacji online dla numeru z panelu. Do F4: powiadomienia salonu SMS-em i e-mailem.
8. Gdy salon dośle czasy wizyt, opisy albo potwierdzi godziny: Backend aktualizuje seed i ładuje go na dev (`seed:dev`, przy zmianie katalogu z `--prune`), Stylistka QA robi odbiór flow.

## Stan zweryfikowany 2026-12-14
Sprawdzone przez PM (tylko odczyt): `git rev-parse HEAD origin/main` → oba `c90d5ed`, `git status --short` puste przed edycją dokumentów; `curl` → 200 dla `/`, `/b/atelier-nouve`, `/b/milosz-mma` na dev; `ENFORCE_APP_CHECK = false` w `functions/src/booking/callables.ts`; opis `--prune` w nagłówku `scripts/seed/seed-dev.ts`.

Sprawdzone przez sesję główną (PM nie powtarzał; komendy w Dzienniku backlogu):
- Bramki przed commitem: lint 0, typecheck 0, `npm test` 34 pliki / 842 testy, build 0, `functions:build` 0, `test:rules` 264, `test:functions` 5 plików / 227.
- Dane: `npm run seed:dev -- --apply --prune` zapisał 53 dokumenty (`atelier-nouve` 45, `milosz-mma` 8) i usunął 20 starych przykładowych kategorii i usług Nouvé; odczyt kontrolny: 8 kategorii, 32 usługi.
- Wdrożenie: `npm run build`, `BOOKING_FUNCTIONS_IN_CLOUD=true npm run deploy:dev -- --non-interactive`, kod 0, pięć funkcji zaktualizowanych.
- Przez HTTP wobec żywych funkcji (dane fikcyjne): rezerwacja bezpłatnej konsultacji (cena 0 zwrócona jako 0), ponowienie, kolizja, odczyt, zły token, zmiana terminu, odwołanie — zgodnie z oczekiwaniem; rekordy testowe usunięte.
- Chromium 375 px na żywym adresie: nowy katalog i terminy do 15:45 w poniedziałek. Frontend Engineer: trzy pełne rezerwacje i odwołania kliknięciami w emulatorze; zrzuty w `C:\Users\mikep\Downloads\bookingapp-zrzuty-2026-12-12\odpowiedzi-salonu\`.

## Stan zweryfikowany 2026-12-13 (zapis historyczny — liczby dokumentów i testów zastąpione wyżej)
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

Bramki przeglądów (stan 2026-12-14 — żadna się nie domknęła, zakres urósł):
- Code Reviewer: `6a69288` i `09c9c15` przejrzane, znaleziska naprawione; `bc45e2b` bez ponownego przeglądu; `seed:dev` łącznie z `--prune` bez przeglądu.
- Art Director: części 2 i 3 zaakceptowane z poprawkami; `8668a57` (zrzuty `popr-*`) oraz zrzuty `06-cena-od-dane.png` i `04-analiza-po-rezerwacji.png` jeszcze nieoglądane.
- Stylistka QA: werdykt z 2026-12-12 („można pokazać salonowi, nie dla prawdziwych klientek") dotyczył danych przykładowych; nowego katalogu i tekstów nie oceniała.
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
- Czy godziny z odpowiedzi salonu zastępują godziny z Booksy i czy dotyczą Agi; jakie będą własne czasy wizyt Kingi (dziś czasy z Booksy, trzy zaokrąglone do 15 min: konsultacja 10→15, Mycie + Stylizacja 40→45, Hair & Head Spa 80→90).
- Czy „Metamorfoza Atelier Premium" to 800 zł „od" i czy ma być dostępna w sobotę (przy 6 h 30 min nie ma tam terminów); czy metamorfozy robi Aga (wniosek z Booksy).
- Numer telefonu salonu do SMS-ów, lista dodatków, opisy usług, vouchery — salon nie przysłał.

## Uwagi
- **Reguły, aplikację i dane salonu wdraża się razem, nigdy osobno** — na dev i w przyszłości na prod. Na prod nie wdrażać niczego do F4: nowe reguły odcięłyby aplikację z kwietnia, a baza prod leży w USA.
- **Na dev nie mogą trafić realne dane klientek** — baza jest w USA, App Check wyłączony, numer telefonu nieweryfikowany. Testy tylko na danych fikcyjnych, z usunięciem rekordów po teście.
- Stały klucz testowy HMAC jest w repo celowo i służy tylko emulatorowi, seedowi i testom; nie wolno ustawić go jako sekretu w chmurze. Prawdziwy klucz na dev to sekret `BOOKING_HMAC_KEY` w wersji 1 — bez zmian wartości, dopóki nie ma skryptu migracyjnego.
- `npm run seed:emulator` pisze wyłącznie do emulatorów; `npm run seed:dev` pisze do `bookingapp-dev` dopiero z `--apply`.
- Kopia dokumentu `tenants/milosz-mma` sprzed nadpisania leży w katalogu tymczasowym sesji głównej, poza repo — katalog może zniknąć.
- Odwołanie i zmiana terminu działają dziś tylko po tokenie klientki. Ścieżka personelu z custom claims przechodzi do F2 razem z panelem.
- Do F4 nie ma SMS-ów ani e-maili: ekran po rezerwacji jest jedynym miejscem z linkiem do wizyty, numer telefonu nie jest weryfikowany, a salon nie dostaje żadnego powiadomienia o nowej rezerwacji.
- Teksty zależne od salonu są dziś w `src/lib/salonTexts.ts`, nie w dokumencie salonu; w `Model.Service` nie ma pola rodzaju wariantów, więc nagłówek kroku to „Wybierz opcję". Oba długi są w backlogu.
- Reguły salonu są rozstrzygnięte odpowiedziami z 2026-12-14 (odwołanie do początku wizyty, bez limitu wizyt — 10 to nasz bezpiecznik, siatka 15 min, usług nie łączymy, w czasie działania farby nie ma drugiej klientki). Dodatki są dziś tylko podpowiedzią w polu wiadomości, która pokazuje się też przy usługach Agi.
- W repo nie ma i nie może być realnych danych klientek.
- `functions/legacy/` to kod uśpiony (Stripe, Resend, Kalendarz Google); kodu autoryzacji Kalendarza Google nie wolno włączyć w obecnej postaci. Uśpiony kod w `src/themes/cage/dormant/` zostaje na starych typach — zasada twarda 8.
- Od 2026-12-14 ta instancja jest jedyna (sesja podglądu zamknięta); mimo to przed edycją `docs/` sprawdź `git log`. `docs/PLAN.md` i `docs/STATE.md` są historyczne.
