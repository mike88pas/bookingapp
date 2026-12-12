import { describe, expect, it } from 'vitest';
import { contactChannels } from './contact';

describe('contactChannels', () => {
  it('pusty telefon to brak przycisku „zadzwoń"', () => {
    const c = contactChannels({ phone: '', city: 'Krosno' });
    expect(c.phone).toBeNull();
    expect(c.phoneHref).toBeNull();
    expect(c.address).toBe('Krosno');
  });

  it('same spacje też traktuje jak brak danych', () => {
    expect(contactChannels({ phone: '   ', email: ' ' })).toMatchObject({
      phone: null,
      email: null,
    });
  });

  it('buduje odnośnik tel: bez spacji i usuwa @ z Instagrama', () => {
    const c = contactChannels({
      phone: '+48 500 000 001',
      instagram: '@atelier.nouve',
      addressLine: 'ul. Słowackiego 1, Rynek',
      city: 'Krosno',
    });
    expect(c.phone).toBe('+48 500 000 001');
    expect(c.phoneHref).toBe('tel:+48500000001');
    expect(c.instagram).toBe('atelier.nouve');
    expect(c.address).toBe('ul. Słowackiego 1, Rynek, Krosno');
  });

  it('brak obiektu kontaktu nie wywraca strony', () => {
    expect(contactChannels(undefined)).toEqual({
      phone: null,
      phoneHref: null,
      email: null,
      instagram: null,
      address: null,
    });
  });
});
