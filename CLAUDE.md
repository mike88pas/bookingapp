# CLAUDE.md — bookingapp

System rezerwacji online dla salonów beauty (produkt wielofirmowy). **Pierwszy salon: Atelier Nouvé** — Hair & Style Boutique w Krośnie (Kinga: styl i moda, Aga: fryzjerstwo), który odchodzi z Booksy. Repo powstało w kwietniu 2026 jako MVP dla trenera MMA (salon `milosz-mma`, motyw „cage") — ten salon ma dalej działać, ale nie jest już priorytetem.

Komunikacja: **polski**.

**Nowa instancja: zacznij od `docs/HANDOFF.md`**, potem uruchom PM Atlasa. Źródło prawdy o decyzjach: `docs/blueprint.md`. Zadania: `docs/backlog.md`. `docs/PLAN.md` i `docs/STATE.md` są historyczne.

## Zasady twarde

1. **Rezerwacje zapisuje wyłącznie serwer.** Tworzenie, odwołanie, zmiana terminu, ręczne wpisy i blokady z panelu idą przez callable Cloud Functions w transakcji z dokumentem dnia (`tenants/{tid}/staff/{sid}/days/{YYYY-MM-DD}`). Przeglądarka nigdy nie pisze do rezerwacji ani do indeksu zajętości.
2. **Cena i czas usługi czytane po stronie serwera** z kolekcji usług. Niczego, co przyszło z przeglądarki, nie traktujemy jako ceny.
3. **Izolacja salonów przez ścieżkę:** wszystkie dane w `tenants/{tid}/...`, role w custom claims (`tenantId`, `role`). Publicznie czytelne są tylko: salon, personel, usługi, dokumenty dni (bez danych osobowych).
4. **Jeden silnik terminów:** `packages/booking-core` (czysty TS, bez Firebase i UI), używany w przeglądarce i w Functions. Każda zmiana logiki = nowy test vitest. Strefa czasowa zawsze jawnie z ustawień salonu (Europe/Warsaw), nigdy z przeglądarki.
5. **Dane osobowe klientek.** Salon jest administratorem, my procesorem. Żadnych realnych danych klientek, numerów telefonów ani eksportów z Booksy w repo (pliki importu trzymamy poza repo). Notatki o alergiach to dane o zdrowiu — osobne pole. Sekrety tylko w `.env` / Secret Manager.
6. **Mobile first i prostota dla klientek.** Projektujemy na ekran 375 px, rezerwacja w najwyżej 5 krokach, bez zakładania konta. Lighthouse mobile ≥ 90, WCAG AA, `prefers-reduced-motion`.
7. **Motywy per salon.** Żadnych kolorów, fontów ani tekstów salonu na sztywno we wspólnych komponentach: tokeny motywu (`[data-theme]`), treści salonu w konfiguracji lub w `sites/<salon>`. Kod motywu „cage" żyje w `src/themes/cage/` i ładuje się leniwie.
8. **Płatności uśpione.** Atelier Nouvé ma `paymentMode: 'none'`. Kodu Stripe nie rozwijamy ani nie aktualizujemy, dopóki Michał nie zdecyduje o zadatkach.
9. **Start od wersji minimalnej.** Pomysły poza bieżącą fazą idą do Icebox (sklep vintage online, lista oczekujących, programy lojalnościowe, aplikacja natywna, rejestracja salonów samoobsługowa).
10. **Testowe SMS-y i e-maile tylko na własne numery i adresy.** Import z Booksy zawsze z wyłączonymi powiadomieniami i z próbą na sucho.
11. **Commity:** `feat:` / `fix:` / `docs:` / `chore:` + opis po polsku, małe kroki. Deploy zawsze z weryfikacją (curl 200, test rezerwacji).

## Fazy (szczegóły w `docs/blueprint.md`)

| Faza | Cel | Stan |
|---|---|---|
| Seed | Blueprint, backlog, zespół agentów | zrobione 2026-12-11 |
| F0 | Fundamenty: test deployu funkcji, narzędzia, nowy model danych i reguły | do zrobienia |
| F1 | Rdzeń rezerwacji: silnik terminów, funkcje, flow klientki | po F0 |
| F2 | Panel Kingi i Agi + instalacja na telefonie | po F1 |
| F3 | Motyw Nouvé i strona-wizytówka | po F1 (może iść równolegle z F2) |
| F4 | SMS i e-mail, uruchomienie na domenie salonu | po F2 i F3 |
| Po starcie | Import z Booksy i przełączenie linków (odłożone decyzją D5) | po F4 |

Dane salonu (usługi, teksty, wygląd z ulotki, godziny): `docs/salon-atelier-nouve.md`.

## Zespół subagentów (`.claude/agents/`)

| Agent | Kiedy używać |
|---|---|
| PM Atlas | początek sesji, planowanie sprintu, nowy pomysł (sprint czy Icebox), aktualizacja `docs/backlog.md` i `docs/HANDOFF.md`; edytuje tylko `docs/` |
| Backend Engineer | Functions, transakcje rezerwacji, reguły Firestore, `booking-core`, SMS/e-mail, import |
| Frontend Engineer | flow rezerwacji, panel, motywy, PWA, `sites/nouve` |
| Art Director „Nouvé" (read-only) | kierunek wizualny, tokeny motywu, krytyka zrzutów ekranu z telefonu |
| Stylistka QA (read-only) | weryfikacja domenowa: usługi, czasy, warianty, koloryzacje, język dla klientek, ergonomia panelu |
| Site QA (read-only) | kontrola przed deployem: widok telefonu, dostępność, Lighthouse, dane osobowe |
| Code Reviewer (read-only) | przed commitem większych zmian w kodzie |

## Stack

- React 19 + Vite 7 + TypeScript (strict) + Tailwind v4; react-router 7
- Firebase: Firestore i Functions v2 w `europe-central2`, Auth (tylko personel; klientki rezerwują bez konta), Hosting
- E-mail: Resend. SMS: SMSAPI.pl (F4). Stripe Connect: uśpiony
- Workspaces npm: `./` (aplikacja), `packages/shared-types`, `functions`; dojdą `packages/booking-core` (F1) i `sites/nouve` (F3)
- Projekty Firebase: `bookingapp-dev` (domyślny), `bookingapp-prod`

## Komendy

```bash
npm install            # wszystkie workspaces
npm run dev            # Vite, port 5173
npm run build          # tsc -b && vite build
npm run emulators      # emulatory Firebase
npm run deploy:dev     # firebase deploy --project bookingapp-dev
npm run deploy:prod    # firebase deploy --project bookingapp-prod
```

## Konwencje

- Ceny w groszach (liczby całkowite). Czas w minutach od północy w strefie salonu; daty jako `YYYY-MM-DD`.
- Typy tylko z `@bookingapp/shared-types`.
- Teksty dla klientek z polskimi znakami (UTF-8). Wyjątek: treść SMS bez znaków diakrytycznych (koszt). To zastępuje dawną regułę „ASCII w stringach".
- Region `europe-central2` wszędzie.

## Znane wady kodu zastanego (do usunięcia w F0–F1)

- `src/lib/slots.ts` nie wykrywa nakładania wizyt, używa strefy przeglądarki.
- `src/lib/booking.ts` zapisuje rezerwację prosto z przeglądarki; brak ochrony przed podwójną rezerwacją.
- `firestore.rules`: `sameTenant()` jest zawsze prawdziwe; tworzenie dostępności i usług prawdopodobnie odrzucane.
- `src/pages/public/TenantPage.tsx` używa tylko pierwszej osoby (`trainers[0]`).
- Brak testów i konfiguracji ESLint; Functions na Node 20.
