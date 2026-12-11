# Backlog — bookingapp (salony beauty, pierwszy salon Atelier Nouvé)

## Stan projektu (2026-12-11)
Seed zrobiony: blueprint zatwierdzony przez Michała, zespół 7 agentów, nowy CLAUDE.md. Kod jest w stanie z 2026-04-14 (MVP dla trenera MMA) i nie został jeszcze zmieniony. Nie wiadomo, czy funkcje da się wdrożyć na `bookingapp-dev` (w kwietniu blokował to plan Blaze i sekrety) — to pierwszy test F0.

## Sprint 1 (F0 — Fundamenty) — cel: bezpieczna podstawa pod rezerwacje dla wielu osób
- [ ] [S][Backend] Test go/no-go: próbna funkcja callable wdrożona na `bookingapp-dev` — wywołanie zwraca odpowiedź, komenda i wynik w Dzienniku
- [ ] [S][Frontend] Konfiguracja ESLint + vitest w aplikacji i w `functions` — `npm run lint` i `npm test` kończą się kodem 0
- [ ] [M][Backend] Runtime Functions na Node 22, aktualizacja `firebase-functions` i `firebase-admin`; Stripe bez zmian — `npm run build` w `functions` zielony, emulator startuje
- [ ] [L][Backend] Nowe typy w `packages/shared-types` (`Staff`, `Service` z `staffIds`/`variants`/`segments`/`bookingMode`, `Tenant` z `paymentMode`/`theme`/`domains`/limitami) — typecheck całego repo zielony
- [ ] [L][Backend] `firestore.rules` oparte na ścieżce `tenants/{tid}/...` i custom claims + testy w emulatorze — anonim nie czyta rezerwacji ani klientek, brak dostępu między salonami, personel tworzy usługę
- [ ] [M][Backend] Skrypt seed: salon `milosz-mma` na nowych ścieżkach + szkic salonu `atelier-nouve` z usługami przykładowymi — strona `/b/milosz-mma` renderuje się z emulatora
- [ ] [S][Stylistka QA] Przegląd modelu usług (warianty długości włosów, segmenty koloryzacji, usługi „na zapytanie") — raport bez BLOKERÓW
- [ ] [S][Code Reviewer] Przegląd reguł i typów przed commitem zamykającym sprint — werdykt OK

## Czeka na Michała
- (2026-12-11) Materiały graficzne salonu: logo, zdjęcia, fonty z projektu Canva
- (2026-12-11) Lista usług z czasami i cenami, godziny pracy Kingi i Agi
- (2026-12-11) Próbny eksport z Booksy (klientki, przyszłe wizyty) — przekazać poza repo
- (2026-12-11) Domena salonu
- (2026-12-11) Potwierdzenie planu Blaze na `bookingapp-dev` i `bookingapp-prod`
- (2026-12-11) Konto SMSAPI.pl i rejestracja nazwy nadawcy (koszt SMS po stronie salonu)
- (2026-12-11) Czy w salonie jest wspólne stanowisko (jedna myjka, jeden pokój konsultacji)
- (2026-12-11) Model rozliczenia z salonem — przed F4
- (2026-12-11) Umowa powierzenia danych z salonem — przed importem

## Następne w kolejce
- F1: `packages/booking-core`, funkcje `createBooking` / `cancelBooking` / `rescheduleBooking`, flow klientki, test 20 równoczesnych rezerwacji
- F2: agenda dzień / 3 dni, ręczna rezerwacja, blokady, karta klientki, edytor usług, PWA + push
- F3: motyw „nouve", `sites/nouve` (Astro), multi-site hosting
- F4: SMSAPI, skan przypomnień, e-maile z brandingiem salonu, import z Booksy, przełączenie

## Icebox (poza bieżącą fazą — nie ruszać)
- Zadatki i płatności online (Stripe uśpiony do decyzji Michała)
- Sklep vintage online
- Publiczne wypełnianie przerw na kolor, blokady zasobów (myjka)
- Lista oczekujących, kod SMS przy rezerwacji, program lojalnościowy
- Samoobsługowa rejestracja kolejnych salonów, aplikacja natywna
- Dokończenie funkcji MMA (vouchery, pakiety)

## Dziennik
- 2026-12-11 — seed: `CLAUDE.md`, `docs/blueprint.md`, `docs/backlog.md`, `docs/HANDOFF.md`, `.claude/agents/` (7 plików); projekt zarejestrowany w `~/optimus/config/projects.yaml`
