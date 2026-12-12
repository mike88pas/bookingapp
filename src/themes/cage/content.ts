// Treści salonu `milosz-mma` (motyw „cage"). Wszystko, co jest specyficzne dla
// tego salonu i czego nie ma w modelu danych, żyje tutaj — nie we wspólnych
// komponentach i nie w bazie. Nazwę salonu, usługi i godziny czytamy z bazy.

export interface Fight {
  opponent: string;
  event: string;
  date: string;
  result: 'W' | 'L';
  method: string;
}

// Nazwiska bez zmian względem wersji z kwietnia 2026 (pisownia niezweryfikowana).
export const FIGHT_RECORD: Fight[] = [
  { opponent: 'Mateusz Krol', event: 'QUEST MMA 7', date: 'maj 2025', result: 'W', method: 'Decyzja jednogłośna' },
  { opponent: 'Filip Grabowski', event: 'QUEST MMA 5', date: '2024', result: 'W', method: 'Decyzja' },
  { opponent: 'Jakub Sakowski', event: 'QUEST MMA 3', date: '2023', result: 'W', method: 'Duszenie (RNC)' },
  { opponent: 'Ivan Volkau', event: 'QUEST MMA 1', date: 'cze 2022', result: 'W', method: 'Decyzja' },
  { opponent: 'Przeciwnik 1', event: 'QUEST MMA', date: '2023', result: 'L', method: 'Decyzja' },
  { opponent: 'Przeciwnik 2', event: 'Gala MMA', date: '2024', result: 'L', method: 'TKO' },
  { opponent: 'Przeciwnik 3', event: 'QUEST MMA', date: '2024', result: 'L', method: 'Decyzja' },
];

export const MILOSZ_BIO_INTRO =
  'Wchodzę do klatki, żeby się sprawdzić. Trenuję ludzi, żeby zmienili swoje życie na lepsze.';

export const MILOSZ_BIO = `Rekord 4–3 w amatorskim MMA. Kategoria półciężka. 7 walk w klatce — każda na oczach publiczności w Krośnie.

Ale ta strona nie jest o moich walkach. Jest o Twoich.

Prowadzę treningi personalne i grupowe w klubie MMA Krosno. Uczę MMA, boksu, grapplingu i przygotowania fizycznego. Nie szukam klientów — szukam ludzi gotowych na zmianę.

Każdy, kto wchodzi na matę, dostaje to samo: pełen szacunek, zero taryfy ulgowej i plan, który działa. Bez znaczenia, czy walczysz amatorsko, czy pierwszy raz zakładasz rękawice.`;

export const MILOSZ_TAGLINE = 'Walczę zawodowo. Trenuję personalnie. Zmieniam ludzi.';

export const ROLE_LINE = 'Trener MMA • Zawodnik MMA • Krosno';

export const SOCIAL_LINKS = {
  instagram: 'https://instagram.com/milosz_wp',
  instagramHandle: '@milosz_wp',
  facebook: 'https://facebook.com/kornasiewicz',
};

export const RECORD_SUMMARY = { wins: 4, losses: 3, draws: 0 };

/** Lista pokazywana w sekcji „O mnie". */
export const SPECIALIZATIONS = [
  'MMA',
  'Grappling / BJJ',
  'Boks',
  'Trening personalny',
  'Przygotowanie fizyczne',
];

/** Klub partnerski — dawniej pole `tenant.partnerClub`, którego nowy model nie ma. */
export const PARTNER_CLUB = {
  name: 'MMA Krosno',
  address: 'Krosno, Polska',
  url: 'https://mma-krosno.pl',
  note: 'Klub zał. 2013 przez Adama Tomasika. Tu się zaczęła moja droga.',
};

/** Główny kolor motywu — dawniej `tenant.brandColor`. Skala kolorów: `cage.css`. */
export const BRAND_COLOR = '#e63946';

/**
 * Dawne pola dokumentu trenera (`specializations`, `achievements`), których
 * nowy model `Staff` nie ma. Wartości przeniesione ze starego seeda. Strona
 * ich dotąd nie wyświetlała (komponent `AchievementsList` nie był podpięty)
 * i nadal nie wyświetla — to dane przykładowe, niepotwierdzone przez trenera.
 */
export const LEGACY_TRAINER_PROFILE = {
  specializations: ['MMA', 'Sparring', 'Boks', 'Grappling'],
  achievements: [
    'Mistrz Polski juniorów MMA',
    'Zawodnik federacji KSW',
    'Trener z certyfikatem EBI',
  ],
};
