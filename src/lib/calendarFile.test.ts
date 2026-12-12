import { describe, expect, it } from 'vitest';
import { buildIcs, icsFold, icsText, icsUtc, visitCalendarEvent } from './calendarFile';
import { contactWay, mapsUrl } from './contact';
import { requestBadge } from './services';
import { salonTexts } from './salonTexts';

const booking = {
  bookingId: 'b-1',
  serviceName: 'Strzyżenie damskie z modelowaniem',
  date: '2026-12-14',
  startMin: 14 * 60,
  endMin: 15 * 60,
};

const input = {
  booking,
  salonName: 'Atelier Nouvé',
  address: 'ul. Słowackiego 1, Rynek, Krosno',
  timezone: 'Europe/Warsaw',
  visitUrl: 'https://example.com/b/atelier-nouve/wizyta/b-1#t=tok_en-123',
  host: 'example.com',
  nowMs: Date.UTC(2026, 11, 12, 19, 5, 9),
};

/** Linie pliku po złożeniu z powrotem linii zawiniętych. */
const unfolded = (ics: string) => ics.replace(/\r\n /g, '').split('\r\n');

describe('plik kalendarza (.ics)', () => {
  it('czas wizyty liczony w strefie salonu i zapisany w UTC (zima: Warszawa = UTC+1)', () => {
    const event = visitCalendarEvent(input);
    expect(event.startMs).toBe(Date.UTC(2026, 11, 14, 13, 0));
    expect(event.endMs).toBe(Date.UTC(2026, 11, 14, 14, 0));
    const lines = unfolded(buildIcs(event));
    expect(lines).toContain('DTSTART:20261214T130000Z');
    expect(lines).toContain('DTEND:20261214T140000Z');
    expect(lines).toContain('DTSTAMP:20261212T190509Z');
  });

  it('lato: Warszawa = UTC+2', () => {
    const event = visitCalendarEvent({
      ...input,
      booking: { ...booking, date: '2026-07-01', startMin: 9 * 60, endMin: 10 * 60 + 30 },
    });
    const lines = unfolded(buildIcs(event));
    expect(lines).toContain('DTSTART:20260701T070000Z');
    expect(lines).toContain('DTEND:20260701T083000Z');
  });

  it('dni zmiany czasu: wiosną i jesienią godzina salonu trafia we właściwą chwilę', () => {
    // Niedziela 29 marca 2026, 10:00 — już czas letni (UTC+2).
    const spring = visitCalendarEvent({
      ...input,
      booking: { ...booking, date: '2026-03-29', startMin: 600, endMin: 660 },
    });
    expect(icsUtc(spring.startMs)).toBe('20260329T080000Z');
    // Sobota 28 marca 2026, 10:00 — jeszcze czas zimowy (UTC+1).
    const before = visitCalendarEvent({
      ...input,
      booking: { ...booking, date: '2026-03-28', startMin: 600, endMin: 660 },
    });
    expect(icsUtc(before.startMs)).toBe('20260328T090000Z');
    // Niedziela 25 października 2026, 10:00 — już czas zimowy (UTC+1).
    const autumn = visitCalendarEvent({
      ...input,
      booking: { ...booking, date: '2026-10-25', startMin: 600, endMin: 690 },
    });
    expect(icsUtc(autumn.startMs)).toBe('20261025T090000Z');
    expect(icsUtc(autumn.endMs)).toBe('20261025T103000Z');
  });

  it('strefa przeglądarki nie ma znaczenia — liczy się strefa salonu', () => {
    const other = visitCalendarEvent({ ...input, timezone: 'America/New_York' });
    expect(icsUtc(other.startMs)).toBe('20261214T190000Z');
  });

  it('nazwa usługi i salonu, adres, link do wizyty w opisie', () => {
    const lines = unfolded(buildIcs(visitCalendarEvent(input)));
    expect(lines).toContain('SUMMARY:Strzyżenie damskie z modelowaniem — Atelier Nouvé');
    expect(lines).toContain('LOCATION:Atelier Nouvé\\, ul. Słowackiego 1\\, Rynek\\, Krosno');
    expect(lines).toContain(
      'DESCRIPTION:Zmiana albo odwołanie wizyty: https://example.com/b/atelier-nouve/wizyta/b-1#t=tok_en-123'
    );
    expect(lines).toContain('UID:b-1@example.com');
  });

  it('token jest tylko w opisie — nie w identyfikatorze ani tytule', () => {
    const lines = unfolded(buildIcs(visitCalendarEvent(input)));
    const withToken = lines.filter((line) => line.includes('tok_en-123'));
    expect(withToken).toHaveLength(1);
    expect(withToken[0].startsWith('DESCRIPTION:')).toBe(true);
  });

  it('salon bez adresu: bez pola LOCATION', () => {
    const ics = buildIcs(visitCalendarEvent({ ...input, address: null }));
    expect(ics).not.toContain('LOCATION');
  });

  it('kształt pliku: CRLF, jedno wydarzenie, zamknięte bloki', () => {
    const ics = buildIcs(visitCalendarEvent(input));
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    const lines = unfolded(ics);
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain('VERSION:2.0');
    expect(lines.filter((line) => line === 'BEGIN:VEVENT')).toHaveLength(1);
    expect(lines.filter((line) => line === 'END:VEVENT')).toHaveLength(1);
  });

  it('żadna linia nie przekracza 75 oktetów, także z polskimi znakami', () => {
    const ics = buildIcs(
      visitCalendarEvent({ ...input, salonName: 'Żółć gęślą jaźń — pracownia fryzur i stylu' })
    );
    const encoder = new TextEncoder();
    for (const line of ics.split('\r\n')) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
    // Zawijanie nie rozcina znaku wielobajtowego.
    expect(unfolded(ics).join('\n')).toContain('Żółć gęślą jaźń — pracownia fryzur i stylu');
  });

  it('icsFold: krótka linia bez zmian, długa zawinięta ze spacją na początku', () => {
    expect(icsFold('SUMMARY:krótko')).toBe('SUMMARY:krótko');
    const folded = icsFold(`X:${'a'.repeat(200)}`);
    const parts = folded.split('\r\n');
    expect(parts.length).toBe(3);
    expect(parts[0].length).toBe(75);
    expect(parts.slice(1).every((part) => part.startsWith(' ') && part.length <= 75)).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(`X:${'a'.repeat(200)}`);
  });

  it('icsText: ucieczka ukośnika, średnika, przecinka i nowej linii', () => {
    expect(icsText('a\\b;c,d\ne\r\nf')).toBe('a\\\\b\\;c\\,d\\ne\\nf');
  });
});

describe('kontakt salonu w tekstach', () => {
  it('sposób kontaktu: telefon, wiadomość albo żaden', () => {
    expect(contactWay({ phone: '500 000 000', instagram: '@salon' } as never)).toBe('phone');
    expect(contactWay({ phone: '  ', instagram: '@salon' } as never)).toBe('message');
    expect(contactWay({ phone: '', email: 'salon@example.com' } as never)).toBe('message');
    expect(contactWay({ phone: '' } as never)).toBe('none');
    expect(contactWay(undefined)).toBe('none');
  });

  it('odnośnik do mapy z zakodowanym adresem', () => {
    expect(mapsUrl('ul. Słowackiego 1, Rynek, Krosno')).toBe(
      'https://www.google.com/maps/search/?api=1&query=ul.%20S%C5%82owackiego%201%2C%20Rynek%2C%20Krosno'
    );
  });

  it('etykieta usługi bez rezerwacji online', () => {
    const service = (consultationServiceId?: string) => ({ consultationServiceId }) as never;
    expect(requestBadge(service('konsultacja-przedluzanie'), true)).toBe('Po konsultacji');
    expect(requestBadge(service('konsultacja-przedluzanie'), false)).toBe('Po konsultacji');
    expect(requestBadge(service(), true)).toBe('Termin ustalamy telefonicznie');
    expect(requestBadge(service(), false)).toBe('Termin ustalamy indywidualnie');
  });

  it('teksty salonu z konfiguracji; domyślne bez rodzaju gramatycznego i bez przykładu', () => {
    expect(salonTexts({ id: 'atelier-nouve' })).toEqual({
      noteExample: 'Np. przyniosę zdjęcie fryzury.',
      cancelThanks: 'Dziękujemy, że dałaś znać.',
    });
    expect(salonTexts({ id: 'milosz-mma' })).toEqual({
      noteExample: null,
      cancelThanks: 'Dziękujemy za informację.',
    });
  });
});
