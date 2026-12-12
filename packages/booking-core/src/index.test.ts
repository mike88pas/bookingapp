import { describe, expect, it } from 'vitest';
import * as core from './index';

describe('publiczne API pakietu', () => {
  it('eksportuje dokładnie uzgodnione funkcje i stałe', () => {
    expect(Object.keys(core).sort()).toEqual(
      [
        'MINUTES_PER_DAY',
        'addDays',
        'bookingWindow',
        'busyForVisit',
        'checkPlacement',
        'checkStart',
        'dateInZone',
        'dayLengthMin',
        'dayOfWeek',
        'freeRanges',
        'hasErrors',
        'instantToZoned',
        'isValidDate',
        'isWithinRanges',
        'listDaySlots',
        'listDaySlotsAnyStaff',
        'normalizeRanges',
        'pickStaffForSlot',
        'planBooking',
        'planBookingAnyStaff',
        'planVisit',
        'rangesOverlap',
        'resolveZonedTime',
        'slotStarts',
        'subtractRanges',
        'validateAvailabilityException',
        'validateBusy',
        'validateService',
        'validateWeeklyAvailability',
        'variantDurationMin',
        'workWindowsForDate',
        'zonedToInstant',
      ].sort(),
    );
  });
});
