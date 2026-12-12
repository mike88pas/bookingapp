// Wspólne zestawy klas dla kontrolek. Wyłącznie tokeny motywu (src/index.css).

const buttonBase =
  'inline-flex items-center justify-center gap-2 rounded-control px-4 text-center type-body font-medium transition-colors duration-fast ease-standard';

/** Główny przycisk ekranu (48 px). Najwyżej jeden wypełniony przycisk na ekran. */
export const primaryButton = `${buttonBase} min-h-action w-full bg-action text-on-action hover:bg-action-hover`;

/** Przycisk drugorzędny na całą szerokość (48 px). */
export const secondaryButton = `${buttonBase} min-h-action w-full border border-line-strong bg-surface text-ink hover:bg-soft`;

/** Zwarty przycisk w wierszu (44 px), wypełniony. */
export const compactPrimaryButton = `${buttonBase} min-h-touch shrink-0 bg-action text-on-action hover:bg-action-hover`;

/** Zwarty przycisk w wierszu (44 px), z obrysem. */
export const compactSecondaryButton = `${buttonBase} min-h-touch shrink-0 border border-line-strong bg-surface text-ink hover:bg-soft`;

/** Karta: tło, podział `line`, promień i cień z motywu. */
export const card = 'rounded-card border border-line bg-surface shadow-card';
