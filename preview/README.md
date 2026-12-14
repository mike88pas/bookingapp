# Podgląd dla salonu — przekazanie (stan 2026-12-13)

Sesja, która budowała podgląd, została zamknięta. Ten plik jest kompletem wytycznych dla instancji pracującej w `~/bookingapp`.

## Co to jest

Samodzielna, statyczna makieta do pokazania Kindze i Adze: strona salonu (`nouve/index.html`) i butik Agi (`nouve/butik/index.html`) z klikalną rezerwacją na niby (`nouve/assets/booking.js`). Nie korzysta z aplikacji, bazy, reguł ani funkcji; nic nie zapisuje i nie wysyła.

- Adres: https://bookingapp-dev--nouve-kh9azsgr.web.app (salon) i `/butik/` (sklep). Kanał podglądu `nouve` projektu `bookingapp-dev`, ukryty przed wyszukiwarkami, wygasa 30 dni po ostatnim wgraniu.
- Salon **nie złożył zamówienia** — Michał robi to poglądowo i sam zdecyduje, kiedy wysłać link. Niczego nie wysyłać do salonu.
- Michał nie pokazał jeszcze linku Kindze ani Adze.

## Ustalenia od Michała (obowiązują także w aplikacji)

- **Kinga = fryzjerstwo, Aga (Agnieszka) = styl i moda + butik.**
- Aga będzie miała **osobną stronę sklepu** (vintage & premium, stacjonarnie i online). Strona salonu promuje butik, przejście Salon ↔ Butik ma być płynne. Sklep jest poza zakresem v1 rezerwacji; silnik sklepu niewybrany.
- Wzór strony sklepu od Agi opisany w `../docs/salon-atelier-nouve.md` (sekcja „Butik Agi"); Michał ma od niej jeszcze inne wzory.
- Na prośbę Michała ze strony salonu usunięto pasek „Podgląd roboczy" i notki robocze w stopkach. Informacja, że rezerwacja jest pokazowa, została tylko w formularzu danych i na ekranie potwierdzenia — **nie usuwać jej**, dopóki rezerwacja nie zapisuje naprawdę.
- Numery telefonów salonu nie trafiają do repo (są na ulotce i w opisie profilu Booksy).

## Prawdziwe dane salonu — do przeniesienia do aplikacji

`../docs/booksy-profil.md` zawiera obecną ofertę z Booksy: **32 usługi z czasem i ceną**, godziny otwarcia, ocenę (4,9 z 265 opinii), opis salonu i linki. Podgląd już ich używa. Dane startowe aplikacji (`scripts/seed/seed-data.ts`) mają nadal usługi przykładowe z `docs/model-uslug.md` i stare godziny — do zastąpienia.

Różnice względem dotychczasowych założeń:
- **Godziny:** pon., śr., pt. 10–18, wt. 10–16, czw. 9–18, sob. 10–15 (nie pon.–pt. 9–18). Najpewniej godziny Kingi; godzin Agi i butiku nie znamy.
- Booksy ma **jedną cenę i jeden czas na usługę**, bez wariantów długości włosów (rozrzut kryje się w „od") i bez podziału koloryzacji na etapy.
- Są usługi, których nie było w modelu: strzyżenie męskie, Head & Hair Spa z masażami, zabiegi (K18, Olaplex, sauna ozonowa, botox, keratyna, nanoplastia), zakupy ze stylistką, trzy poziomy metamorfoz, dwie usługi bezpłatne.

Do potwierdzenia u salonu: cena „Metamorfoza Atelier Premium" (800 zł czy „od 800 zł" — na zrzucie zasłonięta, w podglądzie „od"), który Instagram jest aktualny (`atelier.nouve` z ulotki, użyty na stronie, czy `kh.atelier_nouve` z Booksy), pisownia „Baleyage" i „Accesories", kto wykonuje metamorfozy łączące fryzurę ze stylizacją.

Michał wspomniał, że załatwi login do Booksy — wtedy da się pobrać listę klientek, przyszłe wizyty i zakładkę „Dodatki" (import był odłożony na „po starcie", decyzja D5).

## Pliki

| Plik | Zawartość |
|---|---|
| `nouve/index.html` | strona salonu: baner, manifest, Fryzjerstwo (Kinga), Styl & Moda (Aga), blok butiku, trzy kroki, opinie i zdjęcia „przed i po", kontakt |
| `nouve/butik/index.html` | butik według wzoru Agi: pasek korzyści, baner Warm Collection, 9 kafli kategorii, Nowości, blok salonu z rezerwacją, butik stacjonarny, pasek zaufania, newsletter (atrapy) |
| `nouve/assets/site.css` | wspólny styl obu stron i rezerwacji |
| `nouve/assets/booking.js` | cennik (`CATS`), godziny (`HOURS`), kroki rezerwacji; z tych samych danych rysuje cennik na stronie (`[data-menu]`) |
| `nouve/img/` | zdjęcia (patrz niżej) |
| `kierunek-graficzny.md` | kolory, kroje, zasady, wnioski z przeglądu 16 stron z branży — do wykorzystania przy motywie „nouve" w F3 |
| `prompty-zdjecia.md` | prompty do zdjęć z nazwami plików i proporcjami |
| `../docs/lista-dla-salonu.md` | czego potrzebujemy od Kingi i Agi (z notą, co już mamy z Booksy) |

## Zdjęcia — stan

Wstawione prawdziwe zdjęcia z profilu Booksy (2026-12-14): `salon-fryzjerstwo` (myjnia), `salon-styl` (kącik ze złotym manekinem i plakatem Nouvé), `butik-wnetrze` (torba Nouvé na tle salonu) oraz `efekt-1…8` (wszystkie kolaże „przed i po"). Wygenerowane w OpenArt zostały `salon-hero` (prawdziwe zdjęcie stanowiska Michał odrzucił 2026-12-14: słabo wyglądało i ważyło 353 kB) i `butik-hero`.

Odrzucone z profilu: okładka z napisem, zdjęcie drzwi z numerami telefonów (numery nie trafiają do repo), kadry z osobą, zdjęcia usług (grafiki z napisami, materiał producenta, zrzut cudzego Instagrama) i zdjęcia dodane przez klientki do opinii.

Brakuje (widać tła zastępcze): 9 kafli kategorii `kat-*.webp` i 4 produkty `prod-*.webp`. Michał generuje je w OpenArt i zostawia w `Downloads` jako `openart-image_*.png`.

Wstawianie kolejnych:
1. Obejrzeć plik, wybrać miejsce według `prompty-zdjecia.md`; odrzucić zdjęcia ze znakiem wodnym, napisem albo twarzą patrzącą w obiektyw.
2. Przyciąć do proporcji miejsca (4:5 dla sekcji i kafli, 3:4 dla produktów; banery bez przycinania) i zapisać z pliku PNG jako WebP, jakość ok. 82, w `nouve/img/` pod nazwą z promptów. Ścieżki i tła zastępcze są już w HTML.
3. Sprawdzić zrzuty na 390 px i 1280 px; kadr banera ustawia się przez `background-position` w atrybucie `style` (butik ma `80% 50%`).
4. Wgrać i sprawdzić adres.

Zdjęcia generowane są ilustracją do podglądu. Na stronie produkcyjnej muszą je zastąpić prawdziwe zdjęcia salonu, prac i rzeczy z butiku; zdjęcia „przed i po" wymagają potwierdzenia zgody klientek, a zdjęcia wnętrz — zgody salonu na użycie poza Booksy. Surowe pliki z Booksy leżą poza repo, w `Downloads/bookingapp-booksy/` i `Downloads/bookingapp-booksy-2026-12-14/`.

## Wgranie

Z folderu `preview/`:

```
firebase hosting:channel:deploy nouve --config firebase.preview.json --project bookingapp-dev --expires 30d
```

Wgrywa wyłącznie pliki statyczne na kanał podglądu. Nie używa głównego `firebase.json`, więc nie dotyka funkcji ani reguł — wymóg `npm run build` i `BOOKING_FUNCTIONS_IN_CLOUD=true` z `docs/HANDOFF.md` tego polecenia nie dotyczy. Nigdy nie uruchamiać stąd `firebase deploy` bez `--config firebase.preview.json`.

Po wgraniu: `/` i `/butik/` zwracają 200 (sprawdzać z parametrem w adresie, np. `?v=123`, bo pierwsza odpowiedź bywa ze starej kopii), a `https://bookingapp-dev.web.app/` nadal pokazuje aplikację („Rezerwacja online"), nie podgląd.

## Otwarte

- Kafle kategorii i produkty butiku bez zdjęć.
- W butiku zostały trzy wzmianki o wersji pokazowej: ostatnia pozycja ciemnego paska, „Produkty i ceny przykładowe" pod „Nowościami", notka pod newsletterem. Michał nie prosił o ich usunięcie.
- Baner salonu ma 1200 px szerokości — na dużym monitorze lekko miękki.
- Podgląd i aplikacja to dziś dwa osobne światy. Docelowo (F3) strona salonu powstaje jako `sites/nouve`, a przycisk „Umów wizytę" prowadzi do prawdziwej rezerwacji; podgląd jest wzorem wyglądu i treści, nie kodem do przeniesienia.
- Commity podglądu od `65b6e6c` wzwyż były lokalne w chwili przekazania — wypchnąć razem z następnym pushem.
