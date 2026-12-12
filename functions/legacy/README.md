# functions/legacy — kod uśpiony (kwiecień 2026)

Pliki w tym katalogu to funkcje z MVP dla trenera MMA z kwietnia 2026.
**Nie są kompilowane, bundlowane ani wdrażane** i nigdy nie były wdrożone.

| Plik | Co robił |
|---|---|
| `config.ts` | region, parametry i pięć sekretów (`defineSecret`) |
| `http/createCheckoutSession.ts`, `http/stripeWebhook.ts`, `lib/stripe.ts` | zadatek przez Stripe Connect |
| `calendar/auth.ts`, `calendar/events.ts` | OAuth i wydarzenia w Google Calendar |
| `triggers/onBookingChange.ts` | wyzwalacz Firestore: e-mail i kalendarz po zmianie rezerwacji |
| `email/sendEmail.ts`, `email/templates.ts` | e-maile przez Resend |

## Dlaczego tu leżą

- **Stary model danych.** Kod czyta płaskie kolekcje (`roles`, `bookings`,
  `trainers`), a nie `tenants/{tid}/...`. Nie zadziała na obecnej bazie
  i nie przejdzie obecnych reguł izolacji salonów.
- **Płatności są uśpione** (zasada twarda 8 w `CLAUDE.md`): kodu Stripe nie
  rozwijamy ani nie aktualizujemy, dopóki Michał nie zdecyduje o zadatkach.
  Treść plików jest nietknięta — zostały tylko przeniesione z `functions/src/`.
- **Blokowały wdrożenia.** Import `config.ts` deklaruje sekrety, a Firebase CLI
  wymaga wtedy Secret Managera i wszystkich pięciu sekretów nawet przy
  wdrażaniu jednej, niezwiązanej funkcji.

## Czego ten katalog nie ma

- Nie jest w `functions/tsconfig.json` (`include` obejmuje tylko `src/`),
  więc `tsc` go nie sprawdza. ESLint też go pomija (`eslint.config.js`).
- Nie trafia do bundla esbuilda (`functions/build.mjs` zaczyna od `src/index.ts`).
- Nie jest wysyłany do chmury (`ignore` w `firebase.json`).
- Jego zależności (`stripe`, `googleapis`, `resend`) zostały usunięte
  z `functions/package.json`. Ostatnie używane wersje: `stripe` ^17.5.0,
  `googleapis` ^144.0.0, `resend` ^4.1.0, przy `firebase-functions` 6
  i `firebase-admin` 12. Kod nie był sprawdzany z `firebase-functions` 7
  ani `firebase-admin` 14 (m.in. `import * as admin from 'firebase-admin'`
  i `admin.firestore()` nie istnieją już w wersji 14).

## Zanim cokolwiek stąd wróci

- **`calendar/auth.ts` nie nadaje się do włączenia w obecnej postaci:**
  - adres przekierowania OAuth jest wpisany na sztywno na projekt
    `bookingapp-dev`;
  - uprawnienia są sprawdzane po `uid` wziętym z parametru zapytania, bez
    weryfikacji tożsamości — każdy, kto zna cudzy `uid`, przechodzi kontrolę,
    a ten sam `uid` wraca potem niezweryfikowany w parametrze `state`.
- E-mail (Resend) wraca w F4 jako nowy kod na nowym modelu danych, z dziennikiem
  wysyłek; szablony z `email/templates.ts` mogą posłużyć za punkt wyjścia.
- Sekret deklarujemy w module ładowanym tylko przez funkcję, która go używa
  (`docs/blueprint.md`, tor wdrażania funkcji), a nie we wspólnym `config.ts`.
