# HANDOFF — stan dla nowej instancji (2026-12-11)

## Gdzie jesteśmy
Repo zostało przestawione z „MVP dla trenera MMA" na „produkt rezerwacji dla salonów beauty", z Atelier Nouvé (Krosno) jako pierwszym salonem. Zrobiony jest tylko seed dokumentacji i zespołu agentów. **Kod aplikacji nie został jeszcze zmieniony** — jest w stanie z 2026-04-14.

## Co przeczytać, w tej kolejności
1. `CLAUDE.md` — zasady twarde 1–11 i tabela agentów
2. `docs/blueprint.md` — decyzje D1–D4, architektura, fazy F0–F4, ryzyka
3. `docs/backlog.md` — Sprint 1 (F0)

## Pierwszy krok
Uruchom PM Atlasa, potem zacznij Sprint 1 od testu go/no-go: wdrożenie próbnej funkcji callable na `bookingapp-dev`. Jeśli się nie uda (plan Blaze, sekrety), zatrzymaj się i zgłoś Michałowi — cała architektura opiera się na Cloud Functions.

## Czego nie wiemy
- Czy funkcje kiedykolwiek zostały wdrożone (w kwietniu były blokery).
- Co dokładnie zawiera eksport z Booksy (możliwe, że bez przyszłych wizyt).
- Lista usług, czasy, ceny i godziny pracy salonu — dane przykładowe w seedzie są tymczasowe.
- Jakie materiały graficzne salon ma poza ulotką (ulotka: kremowe tło, złoto-brązowe linie, kontrastowy szeryf w nagłówkach, miękki sans w treści).

## Uwagi
- `scripts/seed-availability.mjs` jest nieśledzony przez git (pozostałość z kwietnia) — zdecyduj przy skrypcie seed w F0, czy go zastąpić.
- Salon `milosz-mma` nie ma danych produkcyjnych; migracja na nowe ścieżki nie wymaga zachowania danych.
