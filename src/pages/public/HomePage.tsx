import { Link } from 'react-router-dom';

/**
 * Strona główna aplikacji rezerwacyjnej. Klientki trafiają bezpośrednio na
 * adres swojego salonu (`/b/:slug`), więc tutaj nie ma treści żadnego salonu.
 */
export function HomePage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
      <h1 className="text-3xl font-semibold text-ink">Rezerwacja online</h1>
      <p className="mt-3 max-w-sm text-muted">
        Aby umówić wizytę, otwórz stronę rezerwacji swojego salonu — link
        znajdziesz na jego stronie albo w mediach społecznościowych.
      </p>
      <Link
        to="/login"
        className="mt-8 inline-flex min-h-11 items-center rounded-control border border-line-strong px-5 font-medium text-ink hover:bg-soft"
      >
        Panel personelu
      </Link>
    </main>
  );
}
