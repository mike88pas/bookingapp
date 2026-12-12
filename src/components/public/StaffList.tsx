import type { Model } from '@bookingapp/shared-types';

/** Wszystkie aktywne osoby salonu — nie tylko pierwsza. */
export function StaffList({ staff }: { staff: Model.Staff[] }) {
  if (staff.length === 0) return null;
  return (
    <ul className="space-y-3">
      {staff.map((person) => (
        <li
          key={person.id}
          className="flex gap-4 rounded-2xl border border-line bg-surface p-4"
        >
          {person.photoUrl ? (
            <img
              src={person.photoUrl}
              alt=""
              width={56}
              height={56}
              loading="lazy"
              className="h-14 w-14 shrink-0 rounded-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-soft font-display text-xl font-semibold text-ink"
            >
              {person.displayName.charAt(0)}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="font-semibold text-ink">{person.displayName}</h3>
            {person.roleLabel && (
              <p className="text-sm text-muted">{person.roleLabel}</p>
            )}
            {person.bio && <p className="mt-2 text-sm text-ink">{person.bio}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
