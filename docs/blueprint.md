# Blueprint — booking dla salonów beauty, pierwszy salon Atelier Nouvé (Krosno)

Źródło prawdy o decyzjach i fazach. Zatwierdzony przez Michała 2026-12-11. Zadania: `docs/backlog.md`. Stan: `docs/HANDOFF.md`.

## Kontekst

Koleżanka Michała prowadzi Atelier Nouvé (Hair & Style Boutique, Rynek w Krośnie; Kinga — styl i moda, Aga — fryzjerstwo) i chce odejść z Booksy na własny system rezerwacji. Bazą jest `~/bookingapp` — MVP bookingu zrobione w kwietniu 2026 dla Miłosza Kornasiewicza (trener MMA), w którym salon fryzjerski był od początku zaplanowany jako „Faza 4 — beauty".

Decyzje Michała (2026-12-11):
- **D1** Budujemy produkt wielofirmowy; Atelier Nouvé to pierwszy salon.
- **D2** Bez płatności online w v1 (płatność w salonie); kod Stripe zostaje uśpiony za ustawieniem salonu.
- **D3** Przypomnienia: SMS + e-mail.
- **D4** Zakres v1: strona-wizytówka, rezerwacja, panel dla Kingi i Agi, import z Booksy, konsultacje stylizacji obok fryzjerstwa. Sklep vintage online poza zakresem.

Stan bazy (zweryfikowany w kodzie): Vite 7 + React 19 + TS + Tailwind v4 + Firebase (Firestore, Functions v2, `europe-central2`), ostatni commit 2026-04-14. Do ponownego użycia: struktura typów, model dostępności per osoba, wyjątki (urlopy), trigger e-mail + Google Calendar, webhook Stripe. **Do napisania od nowa:** silnik slotów (nie wykrywa nakładania wizyt), tworzenie rezerwacji (zapis prosto z przeglądarki, brak ochrony przed podwójną rezerwacją, cena z przeglądarki), reguły Firestore (dziurawe), panel (jest tylko lista), obsługa wielu osób (UI bierze `trainers[0]`). Brak testów, ESLint, PWA i SMS.

Uzupełnienia Michała (2026-12-11, po seedzie):
- **D5** Import z Booksy odłożony — najpierw budujemy i uruchamiamy nasz system, eksport i import później. Punkty o imporcie w F0 i F4 przechodzą do etapu „po starcie".
- **D6** Domenę kupujemy i konfigurujemy sami (DNS, hosting, poczta dla Resend).
- **D7** Godziny 9:00–18:00; jedna myjka i jedno miejsce konsultacji — bez blokady zasobów w v1.
- Dane salonu z ulotki: `docs/salon-atelier-nouve.md`.

Zmiany po Sprincie 1 (2026-12-12):
- **D8** (Michał, 2026-12-12) Functions działają na **Node 24** (`nodejs24`), nie na Node 22 — `nodejs22` jest przestarzały od 2027-04-30, `nodejs24` wspierany do 2028-04-30.
- Ustalenia techniczne Sprintu 1 wpisane w punkty 1, 2, 9 i 10 architektury: role `owner`/`staff` z claimem `staffId`, trzy poziomy danych personelu, `startAt`/`endAt` jako pola pochodne, tor wdrażania funkcji.
- Pytania do Kingi i Agi (20 pytań z `docs/model-uslug.md`) Michał wysyła sam.

Zmiany w Sprincie 2 (2026-12-12): ustalenia techniczne rdzenia rezerwacji wpisane w punkty 11–16 architektury. Są to rozstrzygnięcia wykonawcze sesji głównej i inżynierów, sprawdzone przez Code Reviewera; nie zmieniają decyzji D1–D8.

## Zespół agentów (wzorzec FormaOS / Monolith)

Nowe pliki w `~/bookingapp/.claude/agents/`:

| Agent | Rola | Uprawnienia |
|---|---|---|
| **PM Atlas** | Otwiera każdą sesję, prowadzi `docs/backlog.md` i `docs/HANDOFF.md`, pilnuje zakresu fazy | edycja tylko `docs/` |
| **Backend Engineer** | Functions, transakcje rezerwacji, reguły, SMS/e-mail, import | pełne |
| **Frontend Engineer** | Flow rezerwacji, panel, motywy, PWA, strona salonu | pełne |
| **Art Director „Nouvé"** | Przekłada ulotkę na tokeny motywu (krem/beż, złoto-brąz, szeryf + miękki sans), pilnuje prostoty mobile | read-only + brief |
| **Stylistka QA** | Ekspert domenowy salonu: usługi, czasy, długość włosów, koloryzacje, język klientek | read-only |
| **Site QA** | Testy na widoku telefonu, dostępność, Lighthouse | read-only + Bash |
| **Code Reviewer** | Kopia globalnego; bezpieczeństwo > poprawność > jakość | read-only |

Planowanie w tej sesji wykonali: 2× Explore (kod, agenci/pamięć) i architekt Plan.

## Architektura — kluczowe rozstrzygnięcia

1. **Dane w podkolekcjach `tenants/{tid}/...`** + `{tenantId, role, staffId?}` w custom claims Auth. Reguły oparte na ścieżce usuwają obecne błędy. Prod nie ma danych, więc migracja jest teraz najtańsza. Doprecyzowane w Sprincie 1 (2026-12-12):
   - **Role:** `owner` zarządza salonem (usługi, kategorie, dodawanie osób, profile i grafiki wszystkich); `staff` edytuje wyłącznie własny profil i własny grafik, rozpoznawany po claimie `staffId` (id dokumentu `staff/{sid}`). Konto `staff` bez `staffId` nie ma własnego grafiku. Twarde usuwanie personelu jest zabronione (wyłączanie przez `active`). Odebranie roli wymaga unieważnienia tokenów (`revokeRefreshTokens`) — do zrobienia razem z zarządzaniem personelem w F2.
   - **Trzy poziomy danych personelu:** `staff/{sid}` — publiczny (imię, podpis, bio, zdjęcie, kolejność, aktywność); `staffPrivate/{sid}` — e-mail logowania, telefon, ustawienia powiadomień; czyta `owner` albo sama osoba; `staffSecrets/{sid}` — tokeny integracji; bez dostępu z przeglądarki dla kogokolwiek, wyłącznie serwer.
   - **Dokumenty publiczne** (salon, personel, kategorie, usługi, grafiki, dokumenty dni) mają w regułach listę dozwolonych pól i limity rozmiaru. Dokument salonu jest publicznie listowalny, więc nie może zawierać niczego prywatnego.
   - Ścieżki mają jedno źródło: `paths` w `packages/shared-types/src/model/paths.ts`.
2. **Rezerwacja wyłącznie przez callable Cloud Functions** (`createBooking`, `cancelBooking`, `rescheduleBooking` — także ręczne wpisy i blokady z panelu). Cena i czas czytane po stronie serwera. Źródłem prawdy o terminie są `date` + `startMin`/`endMin` w strefie salonu; **`startAt`/`endAt` to pola pochodne, wyliczane wyłącznie przez serwer** jedną funkcją `zonedToInstant(date, minute, tz)` z `booking-core` — nigdy nie przychodzą z przeglądarki ani nie są liczone drugim sposobem. Każda mutacja rezerwacji aktualizuje w jednej transakcji rezerwację, dokument dnia i kartę klientki. Dokumenty usług i grafików czytane w transakcji są walidowane schematem po stronie serwera. Każda funkcja publiczna ma App Check, limit zapytań i walidację wejścia.
3. **Blokada podwójnej rezerwacji:** dokument `tenants/{tid}/staff/{sid}/days/{YYYY-MM-DD}` z listą `busy[{startMin,endMin,kind,ref}]`, aktualizowany w transakcji razem z rezerwacją. Jest publicznie czytelny i bez danych osobowych, więc służy też do pokazywania wolnych terminów. Rezerwacje pozostają źródłem prawdy; skrypt `rebuildDayIndex` odtwarza indeks.
4. **Wspólny silnik `packages/booking-core`** (czysty TS, używany w przeglądarce i w Functions): siatka 15 min, prawdziwe wykrywanie nakładania, bufory, jawna strefa Europe/Warsaw, minimalne wyprzedzenie i horyzont rezerwacji.
5. **Model usług pod salon:** `staffIds[]` (usługa → wiele osób), kategorie, `variants[]` (włosy krótkie/średnie/długie z własnym czasem i ceną „od"), `segments[]` (praca/przerwa na kolor/praca — w v1 przerwę może wypełnić tylko personel), `bookingMode: 'instant' | 'request'` (np. przedłużanie, metamorfozy na zapytanie).
6. **Nieprzyjścia bez płatności:** link „Potwierdzam / Odwołuję" w przypomnieniu, licznik nieprzyjść na karcie klientki, limit aktywnych rezerwacji na numer, flaga blokady rezerwacji online. App Check + limit zapytań przeciw spamowi.
7. **Motywy per salon:** tokeny Tailwind v4 `@theme` + `[data-theme]`; komponenty MMA przeniesione do leniwie ładowanego `src/themes/cage/`.
8. **Strona-wizytówka jako osobny statyczny serwis** (Astro, `sites/nouve`) na domenie salonu, z cennikiem pobieranym z Firestore przy budowaniu i danymi strukturalnymi `HairSalon`. Rezerwacja na `rezerwacja.<domena>` (wspólna aplikacja, salon rozpoznawany po hoście; `/b/:slug` jako zapas). Panel na centralnej domenie aplikacji.
9. **Aktualizacje zależności tylko blokujące:** Node 24 dla Functions (D8; pierwotnie Node 22), `firebase-functions`, `firebase-admin` (aktualizacja na wejściu F1). Stripe zostaje na 17 (uśpiony kod).
10. **Tor wdrażania funkcji** (Sprint 1, commit `7858977`): `functions` jest **poza workspaces npm** i ma własny `package-lock.json` (po `npm install` trzeba `npm run functions:install`); kod funkcji razem z pakietami workspace (`shared-types`, `booking-core`) jest **bundlowany esbuildem** (`functions/build.mjs`) do jednego pliku, bo zależność workspace nie dociera do Cloud Build; `predeploy` robi typecheck i build. Wynika z tego: ciężkie pakiety ładujemy leniwie, sekret deklarujemy w module ładowanym tylko przez funkcję, która go używa. `npm run deploy:prod` jest zablokowany do F4 — pełne wdrożenie z nowymi regułami bez nowej aplikacji i danych wyłączyłoby stronę.
11. **Dwa bundle funkcji i flaga `BOOKING_FUNCTIONS_IN_CLOUD`** (Sprint 2). `functions/build.mjs` buduje `lib/index.js` (funkcje bez sekretów, dziś `ping`), `lib/booking.js` (funkcje rezerwacji, deklarują sekret `BOOKING_HMAC_KEY`) i punkt wejścia `lib/main.js`. Powód: narzędzie Firebase ogląda wszystkie eksportowane funkcje, także przy wdrażaniu jednej, i samo włącza API Secret Managera, gdy któraś ma sekret. Flaga jest zmienną środowiskową czytaną przy budowaniu; tylko wartość `true` włącza funkcje rezerwacji w chmurze. Domyślnie działają wyłącznie w emulatorze. Włączenie wymaga zgody Michała na Secret Managera. To zastępuje zapis „jeden plik bundla" z punktu 10.
12. **Identyfikatory i token przez HMAC-SHA256** z kluczem `BOOKING_HMAC_KEY`, osobny podklucz dla każdego zastosowania. Identyfikator klientki powstaje z identyfikatora salonu i telefonu w E.164, więc nie da się go odwrócić przez przeliczenie wszystkich numerów, a ten sam numer daje różne identyfikatory w różnych salonach. Identyfikator rezerwacji powstaje z salonu, klientki i klucza idempotencji. Token zarządzania wizytą (256 bitów) powstaje z salonu, rezerwacji i klucza idempotencji; **w bazie jest tylko jego skrót SHA-256**. W emulatorze, seedzie i testach działa stały klucz testowy z repo, którego kod nie przyjmuje poza emulatorem. Skutek: rotacja klucza zmienia identyfikatory klientek i wymaga skryptu migracyjnego (jeszcze go nie ma).
13. **Idempotencja `createBooking`.** Przeglądarka losuje klucz idempotencji raz dla jednej próby rezerwacji. Ponowienie z tym samym kluczem trafia na ten sam dokument, niczego nie zapisuje drugi raz i zwraca ten sam token — dlatego token jest wyliczany, a nie losowany. Klucz idempotencji nie jest zapisywany w bazie.
14. **Link wizyty z tokenem we fragmencie adresu:** `/b/:tenantSlug/wizyta/:bookingId#t=<token>`. Fragment nie trafia do logów serwera ani do nagłówka Referer. Funkcje `getBooking`, `cancelBooking` i `rescheduleBooking` porównują skrót tokenu; zły token i brak wizyty dają tę samą odpowiedź.
15. **Limity prób w kolekcji `rateLimits`** (kolekcja główna, niedostępna z przeglądarki). Liczniki w stałych oknach czasu; identyfikator dokumentu to HMAC, więc w bazie nie ma adresów IP, numerów telefonów ani identyfikatorów wizyt. Progi tymczasowe: 20 wywołań na 10 minut na adres i 8 na 10 minut na numer dla `createBooking`, 30 utworzonych rezerwacji na godzinę na salon, 120 na 10 minut na adres i 40 na 10 minut na wizytę dla funkcji z tokenem. Stare liczniki ma usuwać polityka TTL na polu `expiresAt` (konfiguracja chmury, do zrobienia przy wdrożeniu). App Check ma jeden przełącznik, stałą `ENFORCE_APP_CHECK`, dziś wyłączony.
16. **Kopia ceny i czasu w rezerwacji.** Rezerwacja przechowuje cenę, czas i bufor z chwili umówienia. Zmiana terminu używa tej kopii, a nie bieżącego dokumentu usługi — późniejsza zmiana cennika albo czasu usługi nie zmienia umówionej wizyty.

## Fazy

### Seed (zrobiony 2026-12-11)
- `~/bookingapp`: nowy `CLAUDE.md` (reguły twarde, tabela faz, tabela agentów), `docs/blueprint.md` (ten plan + decyzje D1–D4), `docs/backlog.md` (Sprint F0 w formacie PM Atlasa), `docs/HANDOFF.md`, 7 plików agentów; stare `docs/PLAN.md` i `STATE.md` oznaczone jako historyczne. Commit `docs:` (bez pusha, chyba że Michał poprosi).
- `~/optimus/config/projects.yaml`: wpis `bookingapp` (type `firebase`, category `saas`).
- Pamięć: plik projektu + linia w `MEMORY.md`.
- Dalszy development w osobnej instancji VS Code w `~/bookingapp`, start od PM Atlasa.

### F0 — Fundamenty
- Test „go/no-go": plan Blaze + deploy próbnej funkcji na `bookingapp-dev`.
- Równolegle sprawy z długim terminem: rejestracja nazwy nadawcy SMS (SMSAPI.pl), DNS domeny dla Resend, umowa powierzenia danych, **próbny eksport z Booksy**.
- ESLint, vitest, emulator Firebase; aktualizacja runtime.
- Przepisanie `packages/shared-types/src/index.ts` (`Staff` zamiast `TrainerProfile`, nowe pola `Service` i `Tenant`), `firestore.rules`, skrypt seed/migracji `milosz-mma`.
- **Weryfikacja:** testy reguł w emulatorze (anonim nie czyta rezerwacji ani klientek, brak dostępu między salonami); strona MMA działa na nowych ścieżkach.
- **Stan 2026-12-12: zamknięte warunkowo.** Spełnione w emulatorze i dla funkcji `ping` na dev (Node 24, kod z `shared-types`). Przeniesione do F1 jako kryteria wdrożenia na dev: wywołanie funkcji z prawdziwej przeglądarki, wdrożenie z sekretem, nowe reguły i dane na `bookingapp-dev`. Szczegóły w `docs/backlog.md`.

### F1 — Rdzeń rezerwacji
- `packages/booking-core` zastępuje `src/lib/slots.ts`; `functions/src/booking/{createBooking,cancelBooking,rescheduleBooking}.ts`; przeróbka `src/lib/booking.ts`, `src/pages/public/TenantPage.tsx`, `src/components/booking/*`.
- Flow klientki: kategoria → usługa/wariant → osoba lub „dowolna" → termin → dane (telefon wymagany, e-mail opcjonalny). Samodzielne odwołanie/zmiana przez link z tokenem (w bazie tylko hash).
- `createCheckoutSession` za bramką `paymentMode` — nie w F1: płatności są uśpione (zasada twarda 8), pozycja w Icebox do decyzji Michała o zadatkach.
- Identyfikator klientki: nie goły skrót telefonu (odwracalny i wspólny między salonami), tylko HMAC z kluczem z Secret Manager liczony z `tid` i telefonu; w emulatorze stały klucz testowy.
- **Weryfikacja:** vitest (zmiana czasu, granice dnia); test w emulatorze: 20 równoczesnych rezerwacji jednego terminu → dokładnie 1 sukces; Playwright na widoku telefonu.

### F2 — Panel Kingi i Agi
- Agenda dzień / 3 dni per osoba zamiast `src/pages/app/Dashboard.tsx`; ręczna rezerwacja, blokady czasu, karta klientki (notatki, receptury koloru, historia), edytor usług; podpięcie istniejących `AvailabilityManager` i `BookingDetailsModal`.
- PWA: instalacja na telefonie + powiadomienia push o nowych/odwołanych wizytach (bez zapisu offline).
- **Weryfikacja:** e2e — ręczny wpis i blokada znikają z publicznych terminów; instalacja na iOS i Androidzie.

### F3 — Marka i strona
- Motyw „nouve", fonty hostowane lokalnie (latin-ext); `sites/nouve`; cele multi-site w `firebase.json`.
- **Weryfikacja:** Lighthouse mobile ≥ 95 (SEO, wydajność), test Rich Results, motyw „cage" bez zmian wizualnych.

### F4 — Powiadomienia, import, start
- `functions/src/sms/smsapi.ts`; skan przypomnień co 10 min (idempotentny, cisza nocna, tekst bez polskich znaków); `onBookingChange.ts` i `email/templates.ts` z brandingiem salonu i dziennikiem wysyłek.
- `scripts/import-booksy.mjs` przez ten sam silnik, bez wysyłki powiadomień, z próbą na sucho i raportem zgodności.
- Przełączenie: zamrożenie rezerwacji w Booksy → import → zmiana linków (Wizytówka Google, Instagram) → Booksy tylko do odczytu przez 2 tygodnie.
- **Weryfikacja:** liczby z próby na sucho zgodne z Booksy; prawdziwy SMS i e-mail na domenie produkcyjnej.

## Czeka na Michała / salon
- Materiały graficzne salonu (logo, zdjęcia, fonty z projektu Canva), lista usług z czasami i cenami, godziny pracy.
- Domena salonu; konto SMSAPI (koszt SMS po stronie salonu); potwierdzenie planu Blaze.
- Eksport z Booksy (klientki + przyszłe wizyty — może nie zawierać wizyt, wtedy wpis ręczny w panelu).
- Czy jest wspólne stanowisko (jedna myjka / jeden pokój konsultacji) — wtedy potrzebna blokada zasobu.
- Rozliczenie z salonem (model cenowy produktu) — do ustalenia przed F4.

## Ryzyka
- Blaze/sekrety blokowały deploy funkcji już w kwietniu — dlatego test go/no-go jest pierwszym krokiem F0.
- Notatki o alergiach to dane o zdrowiu — osobne pole, ujęte w umowie powierzenia.
- Telefon klientki jest kopiowany do rezerwacji — usunięcie danych klientki na żądanie musi objąć kartę i rezerwacje (do zaprojektowania z kartą klientki w F2).
- Wdrożenie nowych reguł bez nowej aplikacji i danych wyłącza stronę — reguły, indeksy, dane i hosting wdrażamy razem; `firestore.indexes.json` opisuje jeszcze stary model.
- Funkcje rezerwacji są w jednym pliku bundla (`lib/booking.js`) — ciężki pakiet zaimportowany na górze spowalnia zimny start każdej z nich.
- Limity domen Firebase Hosting wystarczą na dziesiątki salonów; przy setkach potrzebna warstwa proxy.
- Numer telefonu nie jest weryfikowany do czasu SMS-ów w F4: można zarezerwować na cudzy numer albo wyczerpać komuś limit, a kody `phone_limit_reached` i `online_booking_blocked` zdradzają informację o numerze. Ryzyko przyjęte tymczasowo, do potwierdzenia przez Michała.
- Rotacja klucza HMAC bez skryptu migracyjnego odcina istniejące karty klientek od nowych rezerwacji.
- Limit prób na adres ma sens tylko wtedy, gdy funkcja w chmurze widzi adres klientki — do sprawdzenia przy wdrożeniu na dev.
