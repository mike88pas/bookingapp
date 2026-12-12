import { describe, expect, it } from 'vitest';
import * as core from './index';

describe('publiczne API pakietu', () => {
  it('eksportuje dokładnie uzgodnione funkcje i stałe', () => {
    expect(Object.keys(core).sort()).toEqual(
      [
        'MINUTES_PER_DAY',
        'addDays',
        'bookingWindow',
        'checkStart',
        'dateInZone',
        'dayLengthMin',
        'dayOfWeek',
        'freeRanges',
        'instantToZoned',
        'isValidDate',
        'isWithinRanges',
        'listDaySlots',
        'normalizeRanges',
        'rangesOverlap',
        'resolveZonedTime',
        'slotStarts',
        'subtractRanges',
        'workWindowsForDate',
        'zonedToInstant',
      ].sort(),
    );
  });
});
