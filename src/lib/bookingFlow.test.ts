import { describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import {
  ANY_STAFF,
  EMPTY_CHOICE,
  bookableVariants,
  buildFlowSearch,
  canStartFlow,
  firstMissingStep,
  flowSteps,
  formatTimeParam,
  joinBasePath,
  nextStep,
  parseDateParam,
  parseFlowSearch,
  parseTimeParam,
  previousStep,
  resolveSelection,
  resolveStep,
  selectionToChoice,
  serviceEntryPath,
  servicePath,
  servicePerformers,
  stepIndicatorText,
  stepPath,
  stepPosition,
  withStaff,
  withVariant,
} from './bookingFlow';

const ts = {} as Model.FirestoreTimestamp;

function variant(id: string, durationMin = 60): Model.ServiceVariant {
  return {
    id,
    label: id,
    segments: durationMin > 0 ? [{ kind: 'work', durationMin }] : [],
    priceGr: null,
    priceType: 'fixed',
  };
}

function service(overrides: Partial<Model.Service> = {}): Model.Service {
  return {
    id: 'strzyzenie',
    name: 'Strzyżenie',
    description: '',
    categoryId: 'c1',
    order: 1,
    active: true,
    staffIds: ['kinga'],
    bookingMode: 'instant',
    variants: [variant('default')],
    bufferAfterMin: 0,
    updatedAt: ts,
    ...overrides,
  };
}

function person(id: string, overrides: Partial<Model.Staff> = {}): Model.Staff {
  return { id, displayName: id, roleLabel: '', order: 1, active: true, ...overrides };
}

const kinga = person('kinga');
const aga = person('aga', { order: 2 });
const staff = [kinga, aga];

const threeVariants = [variant('short', 45), variant('medium', 60), variant('long', 75)];
/** Strzyżenie u Kingi: trzy warianty, jedna osoba. */
const haircut = service({ variants: threeVariants });
/** Analiza u Agi: jeden wariant, jedna osoba. */
const analysis = service({ id: 'analiza', staffIds: ['aga'] });
/** Usługa dla dwóch osób z wariantami — wszystkie pięć kroków. */
const shared = service({ id: 'wspolna', staffIds: ['kinga', 'aga'], variants: threeVariants });

describe('kroki istniejące dla usługi', () => {
  it('jeden wariant i jedna osoba: usługa, termin, dane', () => {
    expect(flowSteps(analysis, staff)).toEqual(['usluga', 'termin', 'dane']);
  });

  it('kilka wariantów, jedna osoba: dochodzi krok wariantu', () => {
    expect(flowSteps(haircut, staff)).toEqual(['usluga', 'wariant', 'termin', 'dane']);
  });

  it('jeden wariant, kilka osób: dochodzi krok osoby', () => {
    const s = service({ staffIds: ['kinga', 'aga'] });
    expect(flowSteps(s, staff)).toEqual(['usluga', 'osoba', 'termin', 'dane']);
  });

  it('kilka wariantów i kilka osób: pięć kroków, nigdy więcej', () => {
    expect(flowSteps(shared, staff)).toEqual(['usluga', 'wariant', 'osoba', 'termin', 'dane']);
  });

  it('wariant bez czasu trwania nie liczy się do kroku wariantu', () => {
    const s = service({ variants: [variant('ok'), variant('pusty', 0)] });
    expect(bookableVariants(s).map((v) => v.id)).toEqual(['ok']);
    expect(flowSteps(s, staff)).not.toContain('wariant');
  });

  it('nieaktywna osoba i id spoza personelu nie liczą się do kroku osoby', () => {
    const s = service({ staffIds: ['kinga', 'aga', 'nieznana'] });
    const withInactive = [kinga, person('aga', { active: false })];
    expect(servicePerformers(s, withInactive).map((p) => p.id)).toEqual(['kinga']);
    expect(flowSteps(s, withInactive)).not.toContain('osoba');
  });

  it('osoby stoją w kolejności listy personelu, nie w kolejności staffIds', () => {
    const s = service({ staffIds: ['aga', 'kinga'] });
    expect(servicePerformers(s, staff).map((p) => p.id)).toEqual(['kinga', 'aga']);
  });
});

describe('czy flow może się zacząć', () => {
  it('usługa instant z wariantem i aktywną osobą', () => {
    expect(canStartFlow(haircut, staff)).toBe(true);
  });

  it('nie dla usługi na zapytanie, bez wariantu albo bez aktywnej osoby', () => {
    expect(canStartFlow(service({ bookingMode: 'request', variants: [] }), staff)).toBe(false);
    expect(canStartFlow(service({ variants: [] }), staff)).toBe(false);
    expect(canStartFlow(service({ staffIds: ['nieznana'] }), staff)).toBe(false);
    expect(canStartFlow(haircut, [person('kinga', { active: false })])).toBe(false);
  });
});

describe('wskaźnik „Krok N z M"', () => {
  it('strzyżenie u Kingi: wariant to krok 2 z 4', () => {
    const position = stepPosition(flowSteps(haircut, staff), 'wariant');
    expect(position).toEqual({ number: 2, total: 4 });
    expect(stepIndicatorText(position!)).toBe('Krok 2 z 4');
  });

  it('analiza u Agi: termin to krok 2 z 3', () => {
    const position = stepPosition(flowSteps(analysis, staff), 'termin');
    expect(stepIndicatorText(position!)).toBe('Krok 2 z 3');
  });

  it('pełny flow: osoba to krok 3 z 5, dane to krok 5 z 5', () => {
    const steps = flowSteps(shared, staff);
    expect(stepPosition(steps, 'osoba')).toEqual({ number: 3, total: 5 });
    expect(stepPosition(steps, 'dane')).toEqual({ number: 5, total: 5 });
  });

  it('krok nieistniejący dla usługi nie ma numeru', () => {
    expect(stepPosition(flowSteps(analysis, staff), 'wariant')).toBeNull();
  });
});

describe('parametry adresu', () => {
  it('czyta wybór i ignoruje nieznane oraz puste parametry', () => {
    expect(
      parseFlowSearch('?wariant=short&osoba=kinga&data=2026-12-15&godzina=10:30&utm_source=ig')
    ).toEqual({ variantId: 'short', staffId: 'kinga', date: '2026-12-15', time: '10:30' });
    expect(parseFlowSearch('?wariant=&osoba=%20')).toEqual(EMPTY_CHOICE);
    expect(parseFlowSearch('')).toEqual(EMPTY_CHOICE);
  });

  it('zapisuje wybór w stałej kolejności i pomija braki', () => {
    expect(buildFlowSearch(EMPTY_CHOICE)).toBe('');
    expect(buildFlowSearch({ ...EMPTY_CHOICE, staffId: ANY_STAFF, variantId: 'short' })).toBe(
      '?wariant=short&osoba=dowolna'
    );
  });

  it('zapis i odczyt są odwracalne', () => {
    const choice = { variantId: 'long', staffId: 'aga', date: '2027-03-28', time: '09:15' };
    expect(parseFlowSearch(buildFlowSearch(choice))).toEqual(choice);
  });

  it('data musi być prawdziwym dniem w formacie YYYY-MM-DD', () => {
    expect(parseDateParam('2026-12-15')).toBe('2026-12-15');
    expect(parseDateParam('2028-02-29')).toBe('2028-02-29');
    expect(parseDateParam('2026-02-30')).toBeNull();
    expect(parseDateParam('2026-13-01')).toBeNull();
    expect(parseDateParam('15.12.2026')).toBeNull();
    expect(parseDateParam('2026-12-15T10:00')).toBeNull();
    expect(parseDateParam(null)).toBeNull();
  });

  it('godzina w formacie HH:MM, 24 h', () => {
    expect(parseTimeParam('10:30')).toBe(630);
    expect(parseTimeParam('00:00')).toBe(0);
    expect(parseTimeParam('23:59')).toBe(1439);
    expect(parseTimeParam('24:00')).toBeNull();
    expect(parseTimeParam('9:30')).toBeNull();
    expect(parseTimeParam('10:60')).toBeNull();
    expect(parseTimeParam('rano')).toBeNull();
    expect(formatTimeParam(630)).toBe('10:30');
    expect(formatTimeParam(545)).toBe('09:05');
  });
});

describe('walidacja wyboru z adresu', () => {
  it('ważny wariant i osoba', () => {
    const selection = resolveSelection(shared, staff, {
      ...EMPTY_CHOICE,
      variantId: 'medium',
      staffId: 'aga',
    });
    expect(selection.variant?.id).toBe('medium');
    expect(selection.staff).toEqual({ kind: 'person', person: aga });
  });

  it('„dowolna" to ważny wybór tylko przy kilku osobach', () => {
    expect(
      resolveSelection(shared, staff, { ...EMPTY_CHOICE, staffId: ANY_STAFF }).staff
    ).toEqual({ kind: 'any' });
    // Przy jednej osobie wybór jest znany i parametr niczego nie zmienia.
    expect(
      resolveSelection(haircut, staff, { ...EMPTY_CHOICE, staffId: ANY_STAFF }).staff
    ).toEqual({ kind: 'person', person: kinga });
  });

  it('nieistniejący wariant i osoba spoza usługi dają brak wyboru', () => {
    const selection = resolveSelection(shared, [kinga, aga, person('ola')], {
      ...EMPTY_CHOICE,
      variantId: 'xxl',
      staffId: 'ola',
    });
    expect(selection.variant).toBeNull();
    expect(selection.staff).toBeNull();
  });

  it('osoba nieaktywna nie jest ważnym wyborem', () => {
    const three = service({ staffIds: ['kinga', 'aga', 'ola'] });
    const people = [kinga, aga, person('ola', { active: false })];
    expect(
      resolveSelection(three, people, { ...EMPTY_CHOICE, staffId: 'ola' }).staff
    ).toBeNull();
  });

  it('jedyny wariant i jedyna osoba są wybrane bez parametrów, także przy śmieciach w adresie', () => {
    const selection = resolveSelection(analysis, staff, {
      ...EMPTY_CHOICE,
      variantId: 'nie-ma',
      staffId: 'nie-ma',
    });
    expect(selection.variant?.id).toBe('default');
    expect(selection.staff).toEqual({ kind: 'person', person: aga });
  });

  it('godzina bez ważnej daty jest odrzucana', () => {
    expect(
      resolveSelection(analysis, staff, { ...EMPTY_CHOICE, date: '2026-02-30', time: '10:30' })
    ).toMatchObject({ date: null, startMin: null });
    expect(
      resolveSelection(analysis, staff, { ...EMPTY_CHOICE, date: '2026-12-15', time: '10:30' })
    ).toMatchObject({ date: '2026-12-15', startMin: 630 });
  });

  it('do adresu wracają tylko wartości ważne i tylko dla istniejących kroków', () => {
    const fromHaircut = resolveSelection(haircut, staff, {
      variantId: 'short',
      staffId: 'aga',
      date: '2026-12-15',
      time: 'rano',
    });
    expect(selectionToChoice(haircut, staff, fromHaircut)).toEqual({
      variantId: 'short',
      staffId: null,
      date: '2026-12-15',
      time: null,
    });
    const fromAnalysis = resolveSelection(analysis, staff, { ...EMPTY_CHOICE, variantId: 'default' });
    expect(selectionToChoice(analysis, staff, fromAnalysis)).toEqual(EMPTY_CHOICE);
    const any = resolveSelection(shared, staff, { ...EMPTY_CHOICE, staffId: ANY_STAFF });
    expect(selectionToChoice(shared, staff, any).staffId).toBe(ANY_STAFF);
  });
});

describe('pierwszy brakujący krok', () => {
  const steps = flowSteps(shared, staff);
  const select = (raw: Partial<typeof EMPTY_CHOICE>) =>
    resolveSelection(shared, staff, { ...EMPTY_CHOICE, ...raw });

  it('bez wyboru: wariant', () => {
    expect(firstMissingStep(steps, select({}))).toBe('wariant');
  });

  it('z wariantem: osoba; z wariantem i osobą: termin', () => {
    expect(firstMissingStep(steps, select({ variantId: 'short' }))).toBe('osoba');
    expect(firstMissingStep(steps, select({ variantId: 'short', staffId: 'kinga' }))).toBe('termin');
  });

  it('nieważny wariant cofa na krok wariantu mimo ważnej osoby', () => {
    expect(firstMissingStep(steps, select({ variantId: 'xxl', staffId: 'kinga' }))).toBe('wariant');
  });

  it('data bez godziny to nadal brak terminu', () => {
    expect(
      firstMissingStep(steps, select({ variantId: 'short', staffId: 'kinga', date: '2026-12-15' }))
    ).toBe('termin');
  });

  it('komplet wyboru: zostają dane', () => {
    expect(
      firstMissingStep(
        steps,
        select({ variantId: 'short', staffId: 'kinga', date: '2026-12-15', time: '10:30' })
      )
    ).toBe('dane');
  });

  it('usługa z jednym wariantem i jedną osobą zaczyna od terminu', () => {
    const selection = resolveSelection(analysis, staff, EMPTY_CHOICE);
    expect(firstMissingStep(flowSteps(analysis, staff), selection)).toBe('termin');
  });
});

describe('krok do pokazania dla adresu', () => {
  const steps = flowSteps(shared, staff);
  const select = (raw: Partial<typeof EMPTY_CHOICE>) =>
    resolveSelection(shared, staff, { ...EMPTY_CHOICE, ...raw });

  it('dalszy krok bez wcześniejszego wyboru przenosi na pierwszy brakujący', () => {
    expect(resolveStep(steps, select({}), 'termin')).toBe('wariant');
    expect(resolveStep(steps, select({ variantId: 'short' }), 'termin')).toBe('osoba');
    expect(resolveStep(steps, select({ variantId: 'short', staffId: 'kinga' }), 'dane')).toBe('termin');
  });

  it('krok z kompletem wcześniejszych wyborów zostaje', () => {
    expect(resolveStep(steps, select({ variantId: 'short' }), 'osoba')).toBe('osoba');
    expect(resolveStep(steps, select({ variantId: 'short', staffId: ANY_STAFF }), 'termin')).toBe('termin');
  });

  it('cofnięcie na wcześniejszy krok jest zawsze dozwolone', () => {
    const full = select({ variantId: 'short', staffId: 'kinga', date: '2026-12-15', time: '10:30' });
    expect(resolveStep(steps, full, 'wariant')).toBe('wariant');
    expect(resolveStep(steps, full, 'termin')).toBe('termin');
    expect(resolveStep(steps, full, 'dane')).toBe('dane');
  });

  it('krok nieistniejący dla usługi przenosi na pierwszy brakujący', () => {
    const analysisSteps = flowSteps(analysis, staff);
    const selection = resolveSelection(analysis, staff, EMPTY_CHOICE);
    expect(resolveStep(analysisSteps, selection, 'wariant')).toBe('termin');
    expect(resolveStep(analysisSteps, selection, 'osoba')).toBe('termin');
  });
});

describe('sąsiednie kroki', () => {
  it('poprzedni i następny pomijają kroki nieistniejące', () => {
    const steps = flowSteps(haircut, staff);
    expect(previousStep(steps, 'termin')).toBe('wariant');
    expect(previousStep(steps, 'wariant')).toBe('usluga');
    expect(nextStep(steps, 'wariant')).toBe('termin');
    expect(nextStep(steps, 'dane')).toBe('dane');
    expect(previousStep(flowSteps(analysis, staff), 'termin')).toBe('usluga');
  });
});

describe('zmiana wyboru', () => {
  const full = { variantId: 'short', staffId: 'kinga', date: '2026-12-15', time: '10:30' };

  it('nowy wariant albo osoba kasuje dzień i godzinę', () => {
    expect(withVariant(full, 'long')).toEqual({ ...full, variantId: 'long', date: null, time: null });
    expect(withStaff(full, ANY_STAFF)).toEqual({ ...full, staffId: ANY_STAFF, date: null, time: null });
  });

  it('ten sam wybór niczego nie kasuje', () => {
    expect(withVariant(full, 'short')).toEqual(full);
    expect(withStaff(full, 'kinga')).toEqual(full);
  });
});

describe('adresy', () => {
  it('adres usługi i kroku z wyborem w parametrach', () => {
    expect(servicePath('strzyzenie')).toBe('usluga/strzyzenie');
    expect(stepPath('strzyzenie', 'wariant')).toBe('usluga/strzyzenie/wariant');
    expect(stepPath('strzyzenie', 'termin', { ...EMPTY_CHOICE, variantId: 'short' })).toBe(
      'usluga/strzyzenie/termin?wariant=short'
    );
    expect(stepPath('strzyzenie', 'usluga')).toBe('');
  });

  it('wiersz katalogu prowadzi od razu na pierwszy istniejący krok', () => {
    expect(serviceEntryPath(haircut, staff)).toBe('usluga/strzyzenie/wariant');
    expect(serviceEntryPath(analysis, staff)).toBe('usluga/analiza/termin');
    expect(serviceEntryPath(service({ staffIds: ['kinga', 'aga'] }), staff)).toBe(
      'usluga/strzyzenie/osoba'
    );
  });

  it('usługa na zapytanie prowadzi na swój ekran', () => {
    const request = service({ id: 'korekta', bookingMode: 'request', variants: [] });
    expect(serviceEntryPath(request, staff)).toBe('usluga/korekta');
  });

  it('adresy działają z prefiksem salonu i bez niego', () => {
    expect(joinBasePath('/b/atelier-nouve', 'usluga/x/termin')).toBe('/b/atelier-nouve/usluga/x/termin');
    expect(joinBasePath('/b/atelier-nouve', '')).toBe('/b/atelier-nouve');
    expect(joinBasePath('', 'usluga/x/termin')).toBe('/usluga/x/termin');
    expect(joinBasePath('', '')).toBe('/');
    expect(joinBasePath('/b/atelier-nouve/', 'usluga/x')).toBe('/b/atelier-nouve/usluga/x');
  });
});
