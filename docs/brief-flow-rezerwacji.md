# Brief Art Directora: flow rezerwacji klientki (zadanie 7 Sprintu 2, F1)

Stan na 2026-12-12; punkt 12 dopisany wieczorem po przeglądzie kroku terminu i ma pierwszeństwo przed wcześniejszymi punktami. Dotyczy struktury, hierarchii i ergonomii w neutralnym motywie domyślnym; wygląd Nouvé to F3 i ma być tylko podmianą tokenów. Wszystko projektujemy na 375 px.

Werdykt dla ekranów ze Sprintu 1: **poprawki**. Tokeny, spokój i semantyka są dobre, ale katalog jest za długi, a rezerwacja rozwijana wewnątrz karty usługi nie nadaje się do rozbudowy o termin i formularz.

## Sprawy poza frontendem

1. Strona zarządzania wizytą potrzebuje funkcji odczytu wizyty po tokenie (zwraca też termin bezpłatnego odwołania i status) — do zadania 5.
2. Do F4 nie ma SMS-ów ani e-maili: ekran po rezerwacji jest jedynym miejscem z linkiem do odwołania. Żaden tekst w F1 nie obiecuje SMS-a ani e-maila.
3. Treść zgody wymaga pól salonu, których model nie ma: nazwa prawna administratora i adres informacji o danych. Brzmienie zatwierdza Michał.
4. Token wizyty we fragmencie adresu (po `#`), żeby nie trafiał do logów ani nagłówka Referer — do uzgodnienia z backendem.
5. Pole uwagi a dane o zdrowiu (klientka może wpisać alergię) — decyzja Michała.

## 1. Kroki

| Nr | Nazwa we wskaźniku | Nagłówek ekranu | Kiedy pomijany |
|---|---|---|---|
| 1 | Usługa | katalog na stronie salonu | nigdy |
| 2 | Wariant | „Wybierz wariant" | usługa ma jeden wariant |
| 3 | Osoba | „Do kogo?" | usługa ma jedną osobę w `staffIds` |
| 4 | Termin | „Wybierz termin" | nigdy |
| 5 | Twoje dane | „Twoje dane" | nigdy |

- Kategoria i usługa to jeden ekran katalogu. Ekran po rezerwacji nie jest krokiem.
- Krok 3 przy kilku osobach: pierwsza pozycja „Dowolna osoba" z dopiskiem „najwięcej wolnych terminów", pod nią osoby z `roleLabel`.
- Liczba kroków jest wyliczana raz, po wyborze usługi. Wskaźnik pokazuje tylko kroki istniejące dla tej usługi i numeruje je po kolei (strzyżenie u Agi: wariant to „Krok 2 z 4"; analiza u Kingi: termin to „Krok 2 z 3").
- Wskaźnik to tekst „Krok 2 z 4" plus cienki pasek z segmentami; informację niesie tekst. Na katalogu wskaźnika nie ma.
- Kroki 2 i 3 to listy dużych pozycji; stuknięcie od razu przenosi dalej, bez osobnego „Dalej". Przy powrocie wybrana pozycja jest oznaczona.

## 2. Struktura: osobne trasy

Każdy krok to osobna trasa, a wybór żyje w adresie — to daje działający „wstecz", odświeżenie bez utraty wyboru i link do konkretnej usługi.

- Katalog pod adresem salonu. Kroki pod adresem usługi z segmentem kroku; wariant, osoba, data i godzina w parametrach adresu.
- Imię, telefon, e-mail i uwaga nigdy nie trafiają do adresu: pamięć sesji przeglądarki, czyszczona po udanej rezerwacji.
- Wejście na dalszy krok z brakującym lub nieważnym wyborem przenosi na pierwszy brakujący krok.
- Krok pomijany nie zostawia wpisu w historii. Po udanej rezerwacji formularz znika z historii.
- Każdy ekran kroku ma u góry: strzałkę „Wstecz" (44×44 px), nazwę salonu małym tekstem, wskaźnik kroku i nagłówek. Po zmianie trasy fokus idzie na nagłówek, tytuł karty przeglądarki się zmienia.
- Trasy mają działać także bez `/b/:slug` (docelowo salon rozpoznajemy po hoście).
- Dzisiejsze przekierowanie `/b/:tenantSlug/*` na stronę salonu w `src/App.tsx` trzeba zastąpić trasami flow.

## 3. Wybór terminu

- **Dzień:** pasek jednego tygodnia (poniedziałek–niedziela) ze strzałkami tygodnia i nazwą miesiąca nad paskiem. Pole dnia: skrót dnia tygodnia nad numerem; „Dziś" wyróżnione podpisem. Dni zamknięte, pełne, przeszłe i poza horyzontem są przygaszone i niewybieralne, z powodem w etykiecie dla czytnika. Po wejściu zaznaczony jest pierwszy dzień z wolnym terminem.
- **Skrót:** nad paskiem linia „Najbliższy wolny termin: wt. 15 grudnia, 10:30" z przyciskiem „Wybierz".
- **Godziny:** siatka 4 kolumn, przyciski ok. 80×48 px, odstęp 8 px, grupy „Rano" (do 12:00), „Po południu" (12:00–17:00), „Wieczorem" (od 17:00); pusta grupa znika. Format 24-godzinny, cyfry tabelaryczne. Nad siatką „Wizyta potrwa 1 godz."
- Stuknięcie godziny tylko zaznacza; dalej prowadzi przycisk w dolnym pasku.
- **Stany:**
  - ładowanie: szare prostokąty w miejscu siatki i „Wczytuję wolne godziny…", pasek dni widoczny od razu;
  - tydzień bez terminów: „W tym tygodniu nie ma wolnych terminów" i „Pokaż najbliższy wolny termin";
  - brak terminów w całym horyzoncie: spokojny komunikat i kontakt do salonu;
  - błąd wczytania: „Nie udało się wczytać terminów" i „Spróbuj ponownie";
  - termin zniknął w trakcie wybierania: zaznaczenie znika, „Ta godzina właśnie została zajęta";
  - ktoś był szybszy przy wysyłce: powrót na krok terminu z odświeżonymi godzinami i komunikatem „Ten termin przed chwilą ktoś zarezerwował. Wybierz inną godzinę — Twoje dane są zapamiętane.";
  - inna strefa przeglądarki: linia „Godziny podajemy według czasu salonu", tylko gdy strefy się różnią.
- Icebox: kalendarz miesiąca, przerzedzanie godzin, lista oczekujących.

## 4. Katalog usług

Jedna przewijana lista ze zwartymi wierszami i przyklejonym paskiem kategorii (pigułki przewijane poziomo, przenoszą do sekcji i podświetlają bieżącą). Cel: cała lista w około trzech ekranach zamiast dziewięciu.

- **Wiersz usługi:** nazwa (16 px, półgruba), jedna linia „czas · cena", opis najwyżej w dwóch liniach, strzałka z prawej. Cały wiersz jest celem dotyku i prowadzi do flow. Znika przycisk „Umów wizytę" w każdej karcie.
- **Czas przy wariantach:** „od 45 min". Tabela wariantów żyje tylko w kroku wariantu.
- **„Wykonuje":** jeśli wszystkie usługi kategorii robi jedna osoba, imię stoi raz pod nagłówkiem kategorii.
- **Cena:** kwota stała „180 zł"; `priceType: 'from'` albo różne kwoty wariantów „od 180 zł"; przy `priceGr: null` w wierszu nic o cenie, a pod nagłówkiem „Usługi" jedno zdanie „Przy usługach bez podanej ceny kwotę ustalamy w salonie". W kroku wariantu i w podsumowaniu cena jest zawsze (kwota albo „cena ustalana w salonie"); przy „od" dopisek „Ostateczną cenę potwierdzimy w salonie przed rozpoczęciem".
- **„Na zapytanie":** wiersz z plakietką, bez czasu i ceny. Otwiera ekran usługi bez wskaźnika kroków: pełny opis, „Termin i czas ustalamy indywidualnie", główny przycisk „Umów konsultację" (nazwa i czas konsultacji tekstem nad przyciskiem, z `consultationServiceId`), niżej telefon i Instagram. Bez konsultacji głównym działaniem jest kontakt.
- Opis kategorii („Nie wiesz, co wybrać? Umów konsultację koloru") pod nagłówkiem kategorii.
- **Góra strony:** zwarty nagłówek salonu i od razu usługi; zespół z opisami oraz godziny przyjęć i kontakt na dole strony; przycisk „Zobacz usługi" znika.
- Icebox: wyszukiwarka, filtr po osobie.

## 5. Formularz danych (krok 5)

Kolejność: zwarte podsumowanie, pola, zgoda, przycisk.

- **Podsumowanie:** usługa i wariant; data z dniem tygodnia i zakres godzin (największy element); osoba; cena; link „Zmień termin". Pod spodem „Płatność w salonie" (z `paymentMode`) i „Bezpłatnie odwołasz do: …".
- **`preVisitNote`:** tutaj jako notatka „Przed wizytą" na tle `soft` i ponownie na ekranie po rezerwacji; w katalogu nie.
- **Pola:**
  1. Imię i nazwisko — wymagane (wystarczy imię, min. 2 znaki), autouzupełnianie.
  2. Telefon — wymagany, klawiatura telefoniczna, stały przedrostek „+48"; przyjmujemy wklejone spacje, myślniki, „+48", „0048". Podpowiedź: „Zadzwonimy, gdyby coś się zmieniło".
  3. E-mail (opcjonalnie) — klawiatura e-mail, bez autokorekty.
  4. Uwaga dla salonu (opcjonalnie) — dwa wiersze, limit 300 znaków.
  5. Zgoda — wymagane pole wyboru, domyślnie puste, cały wiersz klikalny. Propozycja: „Akceptuję zasady rezerwacji. Administratorem moich danych jest {nazwa prawna salonu}; przetwarza je, żeby umówić i obsłużyć wizytę. Więcej: Informacja o danych." Bez zgód marketingowych.
- Tekst w polach co najmniej 16 px.
- **Błędy:** po opuszczeniu pola i przy wysyłce; fokus na pierwsze błędne pole; komunikat pod polem z ikoną: „Wpisz imię.", „Wpisz numer telefonu — 9 cyfr.", „Sprawdź adres e-mail.", „Zaznacz zgodę, żeby zarezerwować."
- **Błędy z serwera** (nad przyciskiem, dane zostają): limit wizyt na numer „Na ten numer są już umówione {n} wizyty. Kolejną umówisz telefonicznie."; blokada online „Tej wizyty nie umówimy online — zadzwoń do salonu" (bez powodu); za dużo prób „Spróbuj ponownie za kilka minut."; brak sieci „Nie udało się wysłać rezerwacji. Sprawdź połączenie i spróbuj ponownie."
- **Przycisk:** „Rezerwuję wizytę"; w trakcie „Rezerwuję…" i blokada drugiego stuknięcia.

## 6. Ekran po rezerwacji i zarządzanie wizytą

Jeden ekran pod jednym adresem z tokenem, w kilku stanach.

- **Po rezerwacji:** „Wizyta umówiona"; największy element to dzień tygodnia, data, godzina; niżej usługa i wariant, imię osoby, adres, cena, notatka „Przed wizytą". Działania: „Skopiuj link do wizyty" i „Udostępnij" z dopiskiem „Zachowaj ten link — przez niego zmienisz albo odwołasz wizytę"; niżej „Zmień termin" i „Odwołaj wizytę".
- **Wejście z linku:** nagłówek „Twoja wizyta".
- **Odwołanie:** potwierdzenie na stronie („Odwołać wizytę we wtorek 15 grudnia o 10:30?" — „Tak, odwołaj" / „Nie, zostaw"), bez pytania o powód; potem „Wizyta odwołana" i „Umów nową wizytę".
- **Zmiana terminu:** ten sam ekran terminu co w kroku 4, nagłówek „Zmiana terminu", u góry obecny termin, przycisk „Zmień na: śr. 16 grudnia, 12:00".
- **Termin bezpłatnego odwołania minął:** spokojna notatka z przyciskiem telefonu, bez czerwieni.
- **Wizyta po terminie:** „Ta wizyta już się odbyła" i „Umów kolejną".
- **Zły link:** „Nie znaleźliśmy wizyty pod tym linkiem", link do salonu i telefon; nie zdradzamy, czy wizyta istniała.
- „Odwołaj wizytę" to przycisk drugorzędny w kolorze `danger`, nigdy wypełniony.
- Icebox: plik kalendarza, „Jak dojechać", baner „Masz umówioną wizytę".

## 7. Dolny pasek i główny przycisk

- Przyklejony dolny pasek tylko w kroku terminu, po wyborze godziny: linia „wt. 15 grudnia, 10:30–11:30" i przycisk „Dalej" na całą szerokość (48 px). Treść ma dolny odstęp równy wysokości paska.
- W kroku danych przycisk zwykły, pod zgodą — nic nie jest przyklejone przy otwartej klawiaturze.
- Każdy cel dotyku min. 44×44 px, główne przyciski 48 px, odstęp między celami min. 8 px.
- Jeden wypełniony przycisk na ekran.
- Wysokości liczone jednostkami dynamicznymi (pasek adresu Safari).

## 8. Tokeny motywu

Istnieją i zostają: `page`, `surface`, `soft`, `ink`, `muted`, `line`, `line-strong`, `danger`, `success`, `font-sans`, `font-display`.

**Rozdzielić „akcent" od „działania":** `action`, `action-hover`, `on-action` to wypełnienie i tekst głównego przycisku oraz zaznaczonej godziny i dnia; `accent` to wyłącznie dekoracja (linie, ikony, pasek postępu), nigdy tekst. Powód: złoto-brąz Nouvé nie przejdzie kontrastu jako tło przycisku ani jako tekst.

| Grupa | Brakujące tokeny |
|---|---|
| Kolor | `focus`, `danger-soft`, `success-soft` |
| Promienie | `radius-control`, `radius-card`, `radius-pill` |
| Cienie | `shadow-card` (domyślnie brak), `shadow-bar` |
| Typografia | `font-weight-display`, `tracking-display`, `tracking-eyebrow`; role tekstu: tytuł ekranu, tytuł sekcji, nagłówek pozycji, treść 16 px, tekst pomocniczy 14 px, etykieta wersalikami |
| Odstępy | `space-page-x`, `space-section`, `space-card` |
| Rozmiary | `size-touch` (44 px), `size-action` (48 px), `width-content` |
| Ikony | `icon-stroke` |
| Ruch | `duration-fast` (ok. 150 ms), `duration-base` (ok. 200 ms), `ease-standard` |

Zasady: wspólne komponenty nie używają skali `brand-50…900`; godziny, daty liczbowe i ceny zawsze w kroju treści z cyframi tabelarycznymi; obramowanie kontrolek to `line-strong`, `line` tylko do podziałów i kart.

## 9. Dostępność

- `line` na `surface` ma ok. 1,4:1 — nie może być jedyną granicą elementu interaktywnego. Zaznaczenie nigdy samym kolorem (wypełnienie plus ikona albo grubszy obrys); stan nieaktywny nie samą przezroczystością.
- Fokus: widoczny obrys 2 px na każdym elemencie, także na zaznaczonej godzinie. Po zmianie kroku fokus na nagłówku; po błędzie wysyłki na pierwszym błędnym polu; po konflikcie terminu na komunikacie.
- Dzień i godzina jako grupy pól jednokrotnego wyboru z legendami „Dzień" i „Godzina". Etykieta dnia pełna („wtorek, 15 grudnia"), dla niedostępnych z powodem. Po zmianie dnia ogłoszenie „8 wolnych godzin we wtorek 15 grudnia". Ładowanie jako status; konflikt i błędy jako alert.
- Formularz: widoczne etykiety nad polami, błąd powiązany z polem, „opcjonalnie" w etykiecie.
- Układ działa na 320 px i przy tekście 200% (siatka godzin schodzi do 3 kolumn).
- Ruch: bez przesuwania całych ekranów; krótkie przenikanie do 200 ms; przy `prefers-reduced-motion` wszystko natychmiast.

## 10. Co zmienić w obecnych ekranach (od najważniejszego)

1. Katalog: ok. 7200 px wysokości i 17 jednakowych przycisków „Umów wizytę" — zwarte wiersze i pasek kategorii.
2. Rezerwacja wewnątrz karty usługi (`ServiceBookingPanel`) — osobne trasy.
3. Warianty widoczne trzy razy w jednej karcie — tylko w kroku wariantu.
4. „Cena ustalana w salonie" powtarzana przy każdej usłudze — reguła z punktu 4.
5. Sekcja „Zespół" spycha usługi poniżej pierwszego ekranu — zespół na dół.
6. Separator „·" zostaje sam na końcu wiersza — nie może łamać się osobno.
7. Przyciski z długim tekstem łamią się na dwie linie — krótkie etykiety, nazwa lub konto tekstem obok.
8. Czas, cena i opisy wariantów w 14 px — informacje potrzebne do decyzji w 16 px.
9. „Godziny przyjęć" w panelu rezerwacji — na dół strony salonu.
10. Promienie, waga nagłówków i rola `accent` wpisane w komponenty — tokeny z punktu 8, zanim powstaną nowe ekrany.

Zostają: użycie tokenów, cele dotyku 44 px, nazwy wariantów odniesione do ciała, plakietka „Na zapytanie", semantyka i obsługa `prefers-reduced-motion`.

## 11. Zrzuty do akceptacji (375×812, emulator, `atelier-nouve`; MMA tam, gdzie zaznaczono)

1. Katalog: pierwszy ekran i cała strona (MMA).
2. Katalog przewinięty, z przyklejonym paskiem kategorii.
3. Ekran usługi „na zapytanie": z konsultacją i bez.
4. Krok wariantu ze wskaźnikiem „Krok 2 z 4".
5. Krok osoby z „Dowolną osobą" (dane testowe z usługą dla dwóch osób).
6. Krok terminu: stan wyjściowy (MMA); godzina wybrana z dolnym paskiem; ładowanie; tydzień bez terminów; dzień zamknięty; komunikat po konflikcie; wskaźnik „Krok 2 z 3".
7. Krok danych: pusty (MMA); z błędami; z otwartą klawiaturą; z `preVisitNote` i ceną „od"; błąd z serwera.
8. Ekran po rezerwacji (MMA); zarządzanie z linku; odwołanie; zmiana terminu; termin odwołania minął; zły link.
9. Krok terminu i krok danych na 320 px i przy tekście 200%; fokus klawiatury na godzinie; inna strefa czasowa przeglądarki.

## 12. Decyzje po przeglądzie kroku terminu (2026-12-12, wieczór)

Werdykt dla kroku terminu z części 2 (commit `b9960a4`): **zaakceptowany z pięcioma poprawkami**, które Frontend wprowadza w części 3. Poniższe decyzje zmieniają albo doprecyzowują punkty 3, 4, 5, 7, 8 i 9.

1. **Skróty dni tygodnia** w pasku dni są dwuliterowe — zaakceptowane (doprecyzowanie punktu 3).
2. **Pole dnia na 320 px** może mieć co najmniej 36×64 px. To jawny wyjątek od reguły celu dotyku 44×44 px z punktu 7 i dotyczy tylko paska dni na szerokości 320 px.
3. **Linia „wariant · osoba"** zastępuje kartę z wybraną usługą na ekranie terminu — jedna linia tekstu zamiast karty.
4. **Dolny pasek bez cienia.** Token `shadow-bar` z punktu 8 nie jest używany w dolnym pasku.
5. **Siatka godzin ma najwyżej 4 kolumny** (punkt 3); schodzenie do 3 kolumn na wąskim ekranie i przy tekście 200% z punktu 9 pozostaje.
6. **Katalog o długości około 3,9 ekranu jest zaakceptowany** (cel z punktu 4 brzmiał „około trzech ekranów"). Dalsze skracanie tylko treścią — to sprawa dla Stylistki QA i salonu, nie dla układu.
7. **Karta „Najbliższy wolny termin"** (zmiana reguły ze „Skrótu" w punkcie 3): pokazujemy ją tylko wtedy, gdy zaznaczony dzień jest inny niż dzień najbliższego wolnego terminu.
8. **Nowa rola typografii `type-date`** — dopisana do ról tekstu z punktu 8.
