# Podgląd dla salonu (statyczny)

Samodzielna makieta do pokazania Kindze i Adze: strona salonu (`nouve/index.html`) i butik Agi (`nouve/butik/index.html`) z klikalną rezerwacją na niby (`nouve/assets/booking.js`). Nie korzysta z aplikacji, bazy, reguł ani funkcji; nic nie zapisuje i nie wysyła.

- Adres: https://bookingapp-dev--nouve-kh9azsgr.web.app (kanał podglądu `nouve`, wygasa po 30 dniach od ostatniego wgrania, ukryty przed wyszukiwarkami).
- Kierunek graficzny: `kierunek-graficzny.md`. Prompty do zdjęć: `prompty-zdjecia.md`. Lista potrzeb od salonu: `../docs/lista-dla-salonu.md`.

## Wgranie

Z folderu `preview/`:

```
firebase hosting:channel:deploy nouve --config firebase.preview.json --project bookingapp-dev --expires 30d
```

To wgrywa wyłącznie pliki statyczne na kanał podglądu. Nie używa głównego `firebase.json`, więc nie dotyka funkcji ani reguł — ostrzeżenie o `BOOKING_FUNCTIONS_IN_CLOUD` z `docs/HANDOFF.md` tego polecenia nie dotyczy. Nie uruchamiać tu `firebase deploy` bez `--config firebase.preview.json`.

Po wgraniu sprawdzić: `/` i `/butik/` zwracają 200, a `https://bookingapp-dev.web.app/` pokazuje nadal aplikację, nie podgląd.

## Zdjęcia (krok otwarty)

Michał generuje zdjęcia (OpenArt / ChatGPT) według `prompty-zdjecia.md`. Każde miejsce na zdjęcie ma już wpisaną ścieżkę `img/<nazwa>.webp` i tło zastępcze, które widać, dopóki pliku nie ma. Do zrobienia po dostarczeniu plików:

1. Przyciąć do proporcji z tabel w `prompty-zdjecia.md`, zapisać jako WebP (dłuższy bok ok. 1600 px dla banerów, 900 px dla reszty) w `nouve/img/` pod podanymi nazwami.
2. Sprawdzić czytelność tekstu na banerach (telefon 390 px i komputer), w razie potrzeby przesunąć kadr (`background-position`).
3. Wgrać ponownie i sprawdzić adres.

Zdjęcia generowane są tylko ilustracją do podglądu — na stronie produkcyjnej muszą je zastąpić prawdziwe zdjęcia salonu, prac i rzeczy z butiku.
