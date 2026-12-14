// Plik kalendarza (.ics, RFC 5545) z jedną wizytą. Czysty tekst — bez Reacta
// i bez sieci. Plik powstaje WYŁĄCZNIE w przeglądarce klientki: opis zawiera
// link do wizyty z tokenem, więc nie wolno go nigdzie wysyłać ani logować.
import { zonedToInstant } from '@bookingapp/booking-core';
import type { Model } from '@bookingapp/shared-types';

export interface CalendarEvent {
  /** Stały identyfikator wydarzenia (bez tokenu). */
  uid: string;
  title: string;
  location: string | null;
  description: string;
  /** Początek i koniec: milisekundy od epoki. */
  startMs: number;
  endMs: number;
  /** Chwila utworzenia pliku. */
  stampMs: number;
}

export const CALENDAR_FILE_NAME = 'wizyta.ics';
export const CALENDAR_MIME = 'text/calendar;charset=utf-8';

/** Chwila w zapisie UTC: `20261214T130000Z`. */
export function icsUtc(instantMs: number): string {
  return new Date(instantMs)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/** Tekst pola: ukośnik, średnik, przecinek i nowa linia wymagają ucieczki. */
export function icsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

const encoder = new TextEncoder();

/** Linia najwyżej 75 oktetów; ciąg dalszy zaczyna się spacją (RFC 5545, 3.1). */
export function icsFold(line: string): string {
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    // Linie kontynuacji mają o jeden oktet mniej na treść (spacja na początku).
    const limit = parts.length === 0 ? 75 : 74;
    if (size + bytes > limit) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** Treść pliku .ics z jednym wydarzeniem; czasy w UTC, linie zakończone CRLF. */
export function buildIcs(event: CalendarEvent): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//bookingapp//wizyta//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${icsText(event.uid)}`,
    `DTSTAMP:${icsUtc(event.stampMs)}`,
    `DTSTART:${icsUtc(event.startMs)}`,
    `DTEND:${icsUtc(event.endMs)}`,
    `SUMMARY:${icsText(event.title)}`,
    ...(event.location ? [`LOCATION:${icsText(event.location)}`] : []),
    `DESCRIPTION:${icsText(event.description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

const MS_PER_MINUTE = 60_000;

/**
 * Wydarzenie dla wizyty: nazwa usługi i salonu, adres salonu, czas liczony
 * w strefie SALONU (`zonedToInstant`) i zapisany w UTC; w opisie notatka
 * „Przed wizytą" (jeśli usługa ją ma) i link do wizyty. Terminu odwołania
 * w pliku nie ma — zależy od ustawień salonu, a plik się nie odświeża.
 */
export function visitCalendarEvent(input: {
  booking: Pick<Model.ManagedBooking, 'bookingId' | 'serviceName' | 'date' | 'startMin' | 'endMin'> &
    Partial<Pick<Model.ManagedBooking, 'preVisitNote'>>;
  salonName: string;
  address: string | null;
  timezone: string;
  /** Pełny link do wizyty (z tokenem we fragmencie). */
  visitUrl: string;
  /** Domena do identyfikatora wydarzenia. */
  host: string;
  nowMs: number;
}): CalendarEvent {
  const { booking } = input;
  const startMs = zonedToInstant(booking.date, booking.startMin, input.timezone);
  const preVisitNote = booking.preVisitNote?.trim();
  return {
    uid: `${booking.bookingId}@${input.host}`,
    title: `${booking.serviceName} — ${input.salonName}`,
    location: input.address ? `${input.salonName}, ${input.address}` : null,
    // Notatka „Przed wizytą" (np. „przyjdź bez makijażu") idzie przed linkiem.
    description: `${preVisitNote ? `Przed wizytą: ${preVisitNote}\n\n` : ''}Zmiana albo odwołanie wizyty: ${input.visitUrl}`,
    startMs,
    // Rzeczywiste minuty wizyty — także przez zmianę czasu.
    endMs: startMs + (booking.endMin - booking.startMin) * MS_PER_MINUTE,
    stampMs: input.nowMs,
  };
}
