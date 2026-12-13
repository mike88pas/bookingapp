# Kierunek graficzny podglądu Atelier Nouvé (2026-12-13)

Dotyczy tylko statycznego podglądu w `preview/nouve/`. Motyw prawdziwej aplikacji rezerwacji powstaje osobno (faza F3) i może z tego dokumentu skorzystać.

## Założenie: jeden dom, dwa wejścia

Salon (Kinga — fryzjerstwo, Aga — styl i moda) oraz butik Agi (vintage & premium, stacjonarnie i online) to jedna marka. Obie strony mają ten sam nagłówek z przełącznikiem **Salon | Butik**, tę samą typografię, kolory i stopkę. Salon promuje butik blokiem z rzeczami z nowej dostawy; butik promuje salon blokiem „Styl zaczyna się od włosów” z rezerwacją u Kingi i u Agi.

Źródła wyglądu: ulotka salonu (logo „ATELIER / nouvé”, krem i złote linie) oraz wzór strony sklepu od Agi (ciemny pasek korzyści, logo wersalikami, baner kolekcji, kafle kategorii z przyciskiem „Zobacz”, pasek zaufania, newsletter).

## Tokeny

| Rola | Wartość |
|---|---|
| Tło strony | krem `#f6f1ea` |
| Tło sekcji naprzemiennych | beż `#ebe3d8` |
| Tekst, przyciski, ciemne sekcje | espresso `#2a211c` |
| Tekst pomocniczy | `#6f6258` |
| Akcent tekstowy (cytaty, podpisy) | brąz `#6b5446` |
| Detal (cienkie linie, numery sekcji, strzałki) | złoto `#b08d57` — nigdy jako tło ani kolor tekstu treści |

- **Tytuły:** Cormorant Garamond, wersaliki z odstępem; kursywa jako akcent.
- **Znak salonu:** Bodoni Moda w układzie z ulotki („ATELIER” nad „nouvé”). Do podmiany, gdy salon poda krój z Canvy.
- **Treść i przyciski:** Jost; etykiety małymi wersalikami z szerokim odstępem.
- **Przyciski:** prostokątne, cienka ramka, strzałka; rezerwacja zawsze jako pełny przycisk espresso.
- **Zdjęcia:** redakcyjne, ciepłe, matowe, pion 4:5; na telefonie od krawędzi do krawędzi. Prompty: `prompty-zdjecia.md`.
- **Ruch:** powolne zbliżenie zdjęcia w banerze, spokojne wejścia sekcji, przenikanie przy przejściu Salon ↔ Butik; wszystko wyłączone przy ograniczonym ruchu w systemie.

## Co wzięliśmy z przeglądu branży

Przegląd objął 16 otwartych stron; oceniany był układ i treść (z tekstu stron, bez oglądu zdjęć i kolorów).

- **Jeden nagłówek dla salonu i sklepu, dwa równorzędne przyciski w banerze** — glasshousesalon.co.uk, larrykinghair.com.
- **Cennik jako zwykły tekst w kategoriach, cena „od” i rezerwacja przy każdej pozycji** — glasshousesalon.co.uk. Dodajemy czas trwania wizyty: żadna z obejrzanych stron go nie podaje.
- **Blok krzyżowy w połowie strony** (w sklepie „umów wizytę”, w salonie „z naszego butiku”) — ruffians.co.uk, bleachlondon.com. Sam przycisk do osobnej domeny bez wspólnego nagłówka (bullerandrice.com) łączy najsłabiej.
- **Karta rzeczy vintage:** kategoria, rozmiar, stan, cena, oznaczenie „1 sztuka” — archetype.pl, retoldvintage.com.
- **Sekcja „Z nowej dostawy” zamiast kolejnego banera** — thechainvintage.com.
- **Zespół z imienia i specjalizacji, rezerwacja „do konkretnej osoby”** — maniewski.pl.
- **Ocena Google z liczbą opinii blisko góry strony** — miejsce zostawione, wstawimy prawdziwą.

## Czego unikamy

- Slidera w banerze (wzór Agi ma trzy kropki — zostaje jeden mocny kadr; kolejne kolekcje dostaną własne kafle).
- Cennika w PDF, przycisku rezerwacji schowanego w menu albo na dole strony, rezerwacji tylko telefonicznej.
- Złotych gradientów i ozdobnych pism, okien wyskakujących na wejściu, osadzonego widżetu Instagrama.
- Zmyślonych opinii, ocen i zdjęć prac.

## Do decyzji z salonem

- Kategorie sklepu po angielsku („Shoes”, „Bags”, „Accesories”) zostawione jak we wzorze Agi; poprawna pisownia to „Accessories” — do potwierdzenia, czy zapis jest zamierzony.
- Czy znak salonu i znak butiku mają zostać różne (ulotka kontra wzór Agi), czy ujednolicamy.
