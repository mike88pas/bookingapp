# Model usług — wynik przeglądu Stylistki QA (2026-12-11)

Wejście do zadań 5 (typy) i 7 (seed) Sprintu 1. Ulotka salonu wymienia 9 grup usług bez czasów i cen — rozbicie na usługi i wszystkie czasy poniżej są **tymczasowe**, do potwierdzenia przez Kingę i Agę.

## Decyzje przyjęte do typów

1. **Segmenty żyją na wariancie.** Każda usługa `instant` ma co najmniej jeden wariant, każdy wariant ma `segments[]` z co najmniej jednym segmentem. Czas wizyty to suma segmentów; usługa nie ma osobnego `durationMin`.
2. **Cena może być pusta.** Na wariancie `priceGr: number | null` oraz `priceType: 'fixed' | 'from'`. `null` klientka widzi jako „cena ustalana w salonie". Cena „od" zawsze z dopiskiem „Ostateczną cenę potwierdzimy w salonie przed rozpoczęciem".
3. **Wariant to dowolna etykieta**, nie stała lista długości włosów: `variants[{id, label, hint?, segments, priceGr, priceType}]`. Przy jednym wariancie krok wyboru wariantu znika.
4. **Usługa „na zapytanie"** (`bookingMode: 'request'`): warianty i segmenty opcjonalne. Klientka widzi opis i dwie drogi: „Umów konsultację" (zwykła usługa `instant`) albo telefon i Instagram. Właściwą wizytę wpisuje personel w panelu z ręcznie podanym czasem.

## Segmenty i zajętość

- Rodzaje segmentów: `work` (osoba zajęta) i `processing` (czas działania).
- Przerwa krótsza niż 30 min nie jest segmentem — taka usługa ma jeden segment pracy.
- Rezerwacja online traktuje całą wizytę razem z przerwą jako zajętą.
- Wpis z panelu koliduje tylko z segmentami `work` tej samej osoby (dwie koloryzacje „na zakładkę" to normalna praktyka). Panel ostrzega, gdy wpis wystaje poza przerwę, ale nie blokuje.
- `DayIndex.busy[].kind`: `'work' | 'processing' | 'block'` (`block` = przerwa, urlop, blokada ręczna). `ref` to id rezerwacji lub blokady, nigdy dane klientki.
- Wizyta z segmentami musi mieścić się w godzinach pracy w całości, łącznie z wykończeniem.
- Wszystkie czasy są wielokrotnością 15 min — siatka 15 min wystarcza.

## Warianty długości włosów

- Nazwy z odniesieniem do ciała: „Krótkie — do brody", „Średnie — do ramion", „Długie — za ramiona". Czwarty próg tylko, jeśli Kinga tak wycenia.
- Gęstość nie jest osobną osią: podpowiedź przy wariancie i cena „od".
- Wariant zmienia czas i cenę; w koloryzacji zmienia nakładanie i wykończenie, a czasu działania nie. Wyjątek: przy odroście zmienia się tylko suszenie.
- Rezerwacja zapisuje kopię etykiety wariantu, segmentów i ceny z chwili rezerwacji. Zmiana wariantu i wydłużenie trwającej wizyty w panelu — F2.

## Pola

**`Service`:** `id`, `name`, `description`, `categoryId`, `order`, `active`, `staffIds[]`, `bookingMode: 'instant' | 'request'`, `variants[]`, `bufferAfterMin` (domyślnie 0, niewidoczne dla klientki), `preVisitNote?` (np. „analiza kolorystyczna bez makijażu").

**Kategorie** definiowane przez salon: `id`, `name`, `order` (stała lista `mma | fitness | yoga...` się nie nadaje).

**`Staff`:** `id`, `displayName`, `roleLabel`, `bio?`, `photoUrl?`, `order`, `active`. Dokument jest publicznie czytelny — e-mail logowania, telefon i token Google muszą trafić do dokumentu prywatnego.

**`Tenant` (limity):** krok siatki 15, minimalne wyprzedzenie, horyzont rezerwacji, termin bezpłatnego odwołania, limit aktywnych rezerwacji na numer.

**`Client`:** `name`, `phone` (znormalizowany, klucz deduplikacji), `email?`, `notes?`, `allergyNotes?` (osobno — dane o zdrowiu), `noShowCount`, `onlineBookingBlocked`, `source: 'online' | 'panel' | 'import'`.

**`Booking`:** kopia nazwy usługi, etykiety wariantu, segmentów, ceny i typu ceny; `source`, `clientNote?`, `staffNote?`, `clientConfirmedAt?`.

**Zbędne w wersji minimalnej:** `maxParticipants`, `giftEligible`, `requiresPreauth`, `noShowFee`, `currency` na usłudze, `trainerId`, `locationType`, `locationAddress`, `Vertical`, `tags` i `uid` na kliencie, liczniki rezerwacji.

**Później (F2):** receptury koloru jako podkolekcja przy klientce (data, treść, powiązana wizyta).

## Usługi do seeda

Czasy w minutach, zapis segmentów: praca / działanie / praca; trzy wartości to warianty krótkie | średnie | długie. Ceny: brak w materiałach salonu, w seedzie `priceGr: null`.

| Osoba | Kategoria | Usługa | Tryb | Czas |
|---|---|---|---|---|
| Kinga | Strzyżenia | Strzyżenie damskie z modelowaniem | instant | 45 \| 60 \| 75 |
| Kinga | Strzyżenia | Podcięcie grzywki | instant | 15 |
| Kinga | Strzyżenia | Strzyżenie męskie (do potwierdzenia, czy salon je robi) | instant | 30 |
| Kinga | Koloryzacje | Farbowanie odrostu | instant | 30/45/30 \| 30/45/45 \| 30/45/60 |
| Kinga | Koloryzacje | Koloryzacja całościowa | instant | 30/45/30 \| 45/45/45 \| 60/45/60 |
| Kinga | Koloryzacje | Tonowanie / odświeżenie koloru | instant | 60 \| 75 \| 90 (jeden segment) |
| Kinga | Koloryzacje | Refleksy / balayage | instant (do potwierdzenia) | 90/30/60 \| 120/30/75 \| 150/30/90 |
| Kinga | Koloryzacje | Odświeżenie blondu (odrost z tonowaniem) | instant (do potwierdzenia) | 45/45/60 \| 45/45/75 \| 45/45/90 |
| Kinga | Koloryzacje | Koloryzacja ze strzyżeniem | instant | jak koloryzacja całościowa, ostatni segment +30 |
| Kinga | Koloryzacje | Korekta koloru / dekoloryzacja | request | bez czasu |
| Kinga | Koloryzacje | Konsultacja koloru | instant | 30 |
| Kinga | Pielęgnacja i regeneracja | Zabieg regenerujący z modelowaniem | instant | 60 \| 75 \| 90 |
| Kinga | Hair Spa | Rytuał Hair Spa | instant | 75 \| 90 \| 90 |
| Kinga | Przedłużanie | Konsultacja przed przedłużaniem | instant | 30 |
| Kinga | Przedłużanie | Przedłużanie — zakładanie | request | bez czasu |
| Kinga | Przedłużanie | Przedłużanie — podciągnięcie / zdjęcie | request | bez czasu |
| Aga | Analizy | Analiza kolorystyczna | instant | 90 + bufor 15 |
| Aga | Analizy | Analiza sylwetki | instant | 90 + bufor 15 |
| Aga | Stylizacje | Konsultacja stylu (w salonie) | instant | 60 |
| Aga | Stylizacje | Kapsuła garderoby | request | bez czasu |
| Aga | Metamorfozy | Konsultacja przed metamorfozą | instant | 30 |
| Aga | Metamorfozy | Metamorfoza wizerunkowa | request | bez czasu |

Butik Vintage Premium jest poza modelem usług — tylko treść na stronie.

## Uwagi do flow i treści

- Wizyty łączone: w v1 gotowe połączenia jako osobne pozycje (np. „Koloryzacja ze strzyżeniem"). Koszyk usług i dodatki — Icebox.
- Opis koloryzacji mówi wprost, czy cena obejmuje mycie i modelowanie.
- W opisach kategorii koloru: „Nie wiesz, co wybrać? Umów konsultację koloru".
- Krok „osoba lub dowolna" pomijany, gdy usługa ma jedną osobę w `staffIds`.
- Icebox: formularz zapytania ze zdjęciem włosów, okna godzin per usługa (światło dzienne), `locationType` i czas dojazdu.
- Notatki o alergiach to dane o zdrowiu wpisywane przez personel — podstawa prawna i zgoda do ujęcia w umowie powierzenia.

## Pytania do Agi i Kingi

1. Czy Aga to styl i moda, a Kinga fryzjerstwo? Czy któraś usługa jest wspólna?
2. Pełna lista usług z czasami i cenami. Czy rozbicie z tabeli odpowiada temu, co jest na Booksy?
3. Kinga: ile progów długości stosujesz i jak je nazywasz? Czy gęstość liczysz osobno?
4. Kinga: ile trwa nakładanie, działanie i wykończenie przy odroście, całości, balayage i odświeżeniu blondu?
5. Kinga: czy w czasie działania farby faktycznie przyjmujesz drugą klientkę? Na jakie usługi?
6. Kinga: czy cena koloryzacji zawiera mycie, modelowanie i podcięcie końcówek?
7. Kinga: czy balayage i blond nowa klientka może zarezerwować sama, czy tylko po konsultacji?
8. Czy konsultacje są płatne i ile trwają?
9. Kinga: czy strzyżesz mężczyzn i dzieci? Czy robisz samo modelowanie, upięcia, keratynę?
10. Kinga: czy podciągnięcie przedłużanych włosów stała klientka może rezerwować sama?
11. Kinga: czy wymagasz próby uczuleniowej przed pierwszą koloryzacją?
12. Aga: ile trwają analizy? Robisz je także w parach albo jako pakiet kolor + sylwetka?
13. Aga: czy analiza kolorystyczna wymaga światła dziennego (ograniczenie godzin zimą)?
14. Aga: czy po analizie potrzebujesz czasu na opracowanie materiałów?
15. Aga: co dokładnie kryje się pod „stylizacje i kapsuły garderoby"? Co odbywa się w salonie, a co u klientki lub w sklepach?
16. Metamorfoza: z jakich etapów się składa i czy zawsze uczestniczycie obie?
17. Ile czasu potrzebujecie między klientkami na sprzątanie stanowiska? Macie stałą przerwę w ciągu dnia?
18. Dni pracy: czy sobota jest pracująca? Czy godziny obu osób są takie same?
19. Z jakim najmniejszym wyprzedzeniem przyjmujecie rezerwację online? Do kiedy klientka może odwołać bez konsekwencji?
20. Co mówi klientce przypomnienie przed wizytą (np. „bez makijażu")?

## Pytania do salonu — druga tura (2026-12-12)

Powstały po przeglądzie gotowego flow rezerwacji przez Stylistkę QA. Do odpowiedzi salonu obowiązują wartości tymczasowe; rekomendacje Stylistki QA są propozycjami, nie ustaleniami.

1. Czy za późne odwołanie albo nieprzyjście coś u Was grozi, czy po prostu prosicie o telefon?
2. Klientka umawia się na jutro i po chwili chce odwołać. Wolicie, żeby zrobiła to sama w telefonie, czy żeby dzwoniła?
3. Ile wizyt naprzód może mieć jedna klientka na jeden numer (np. mama z córkami)? Przyjęliśmy 3.
4. Na ile tygodni naprzód otwieracie kalendarz? Przyjęliśmy 2 miesiące.
5. Godzina 18:00 to wyjście ostatniej klientki czy ostatnie rozpoczęcie wizyty?
6. Czy wizyta może zacząć się o dowolnym kwadransie (np. 14:15), czy tylko o pełnej godzinie i wpół, żeby nie robiły się dziury?
7. Kinga: jakie usługi klientki najczęściej biorą razem (np. odrost + strzyżenie, strzyżenie + pielęgnacja)?
8. Kinga: czym różni się zabieg regenerujący od Hair Spa? Jedno zdanie o każdym. Mogą być w jednej grupie na liście?
9. Kinga: czy tonowanie po rozjaśnianiu wchodzi w czas i cenę balayage i blondu, czy to osobna pozycja?
10. Kinga: jak klientka ma przyjść na koloryzację — włosy umyte czy nie? Ma coś przynieść (zdjęcia)?
11. Kinga: czy klientka z alergią na farbę albo w ciąży ma Was uprzedzić przed wizytą? Jak?
12. Aga: co przygotować na analizę sylwetki i konsultację stylu (strój, zdjęcia ubrań)?
13. Aga: czy Analizy, Stylizacje i Metamorfozy mogą być na liście jedną grupą „Styl i wizerunek"?
14. Wystarczy Wam imię i telefon klientki, czy chcecie też nazwisko?
15. Jak można u Was płacić: gotówka, karta, BLIK?
16. Jaki numer podać klientkom do odwołań na ostatnią chwilę? Wolicie telefon, SMS czy Instagram? Odbieracie w trakcie pracy?
17. Co robicie, gdy klientka spóźnia się 15 minut?
18. Gdzie najlepiej zaparkować i jak trafić do wejścia? Jedno zdanie do potwierdzenia wizyty.
19. Sprzedajecie vouchery? Mają być widoczne na stronie?
20. Jak chcecie się dowiadywać o nowej rezerwacji i odwołaniu (SMS, e-mail)? Która z Was?
21. Kinga: czy przy rozjaśnianiu (balayage, blond) możesz w czasie działania przyjąć inną klientkę, czy jesteś wtedy zajęta?

Propozycje Stylistki QA, które te pytania rozstrzygną: odwołanie online zawsze do startu wizyty zamiast do 24 h, z oznaczeniem jako późne (1, 2); limit 5 zamiast 3 wizyt na numer (3); starty co 30 minut zamiast co 15 (6); odrost ze strzyżeniem jako osobna usługa (7); połączenie „Pielęgnacji i regeneracji" z „Hair Spa" (8) oraz Analiz, Stylizacji i Metamorfoz w „Styl i wizerunek" (13); balayage i odświeżenie blondu jako jeden segment pracy (9, 21). Bez osobnego pytania w tej turze zostają: bufor po usługach fryzjerskich (pytanie 17 pierwszej tury), czwarty próg długości włosów dla koloru (pytanie 3 pierwszej tury) oraz ceny, o które trzeba poprosić przed startem.

## Odpowiedzi salonu na drugą turę (2026-12-14)

Przekazane przez Michała. Numeracja według wiadomości wysłanej do salonu (pytania wspólne 1–13, Kinga 14–19, Aga 20–21), nie według listy powyżej. Odpowiadała głównie Kinga. Tam, gdzie odpowiedź różni się od `docs/booksy-profil.md`, obowiązuje odpowiedź.

| Nr | Temat | Odpowiedź | Co z tego wynika |
|---|---|---|---|
| 1 | Późne odwołanie, nieprzyjście | Nic nie grozi, bez przedpłat; salon prowadzi własną prywatną „czarną listę" | Brak kar w tekstach. Blokada rezerwacji online dla numeru (`onlineBookingBlocked`) potrzebna w panelu (F2) |
| 2 | Odwołanie | Klientka odwołuje sama | Odwołanie i zmiana online do początku wizyty (`freeCancelMin: 0`) |
| 3–4 | Limit wizyt i horyzont | Bez limitu wizyt; kalendarz otwarty 6 miesięcy naprzód | `horizonDays: 180`; limit na numer 10 wyłącznie jako bezpiecznik |
| 5 | Godziny | Wtorek i środa 8–18, pozostałe dni 8–16, sobota 8–13; wizyta musi skończyć się przed zamknięciem | Nowy grafik; reguła „wizyta w całości w godzinach" potwierdzona. Różni się od Booksy — do potwierdzenia, czy to nowe godziny i czy dotyczą Agi |
| 6 | Początek wizyty | Dowolny | Siatka 15 min zostaje |
| 7 | Dane klientki | Imię i telefon wystarczą | Bez zmian |
| 8 | Płatność | Gotówka, BLIK, bez przedpłat | Tekst po rezerwacji |
| 9 | Odwołania na ostatnią chwilę | SMS albo przez stronę | Numer do SMS-ów nadal niepodany |
| 10 | Spóźnienie | Najwyżej 10 minut | Tekst po rezerwacji |
| 11 | Parking | Parking przy ul. Legionów (więcej miejsca) albo pod salonem | Tekst po rezerwacji |
| 12 | Vouchery | Są, mogą być na stronie; salon przyśle | Czeka na materiały; poza v1 rezerwacji |
| 13 | Powiadomienia dla salonu | SMS i e-mail, obie | F4 |
| 14 | Łączenie usług | Nie łączyć usług w jednej rezerwacji. Dodatki (Olaplex Bond, K18, masaż głowy, sauna ozonowa, okazyjna stylizacja) jako notatka przy rezerwacji albo wybór dodatku; lista dodatków ma przyjść | Na razie podpowiedź przy polu wiadomości; wybór dodatków do rozważenia po otrzymaniu listy |
| 15–16 | Tonowanie | Po rozjaśnianiu jest zawsze w cenie; tonowanie bywa też osobną wizytą (odświeżenie koloru). Opisy usług salon przyśle | Zgodne z cennikiem Booksy |
| 17 | Czas działania farby | Nie przyjmuje innej klientki w trakcie | Każda usługa to jeden ciągły segment pracy; segmenty „działanie" nieużywane w tym salonie |
| 18 | Przygotowanie do koloryzacji | Nie pisać | Bez notki przed wizytą przy koloryzacjach |
| 19 | Alergie, ciąża | Nie uwzględniać; takie klientki dzwonią wcześniej | Bez osobnego pytania; nasz dopisek, żeby nie pisać o zdrowiu w wiadomości, zostaje (ochrona danych) |
| 20 | Analizy — przygotowanie | Bez makijażu, w prostym ubraniu (legginsy, koszulka albo bluza) | `preVisitNote` przy analizach |
| 21 | Grupa usług Agi | Jedna grupa ze stylem, analizami i metamorfozami | Jedna kategoria „Styl i wizerunek" |

Nadal czekamy na: numer telefonu salonu do SMS-ów, czasy trwania wizyt (Kinga zapowiedziała własne; do tego czasu czasy z Booksy), opisy usług, listę dodatków, vouchery, potwierdzenie godzin Agi.
