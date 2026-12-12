import type { Model } from '@bookingapp/shared-types';
import { card } from '@/components/ui/styles';

/** Zdjęcie osoby albo kółko z inicjałem. */
export function StaffAvatar({ person }: { person: Model.Staff }) {
  return person.photoUrl ? (
    <img
      src={person.photoUrl}
      alt=""
      width={48}
      height={48}
      loading="lazy"
      className="size-12 shrink-0 rounded-pill object-cover"
    />
  ) : (
    <span
      aria-hidden="true"
      className="flex size-12 shrink-0 items-center justify-center rounded-pill bg-soft type-section-title text-ink"
    >
      {person.displayName.charAt(0)}
    </span>
  );
}

/** Wszystkie aktywne osoby salonu — nie tylko pierwsza. */
export function StaffList({ staff }: { staff: Model.Staff[] }) {
  if (staff.length === 0) return null;
  return (
    <ul className={`${card} divide-y divide-line`}>
      {staff.map((person) => (
        <li key={person.id} className="flex gap-3 p-card">
          <StaffAvatar person={person} />
          <div className="min-w-0">
            <h3 className="type-item-title text-ink">{person.displayName}</h3>
            {person.roleLabel && (
              <p className="type-support text-muted">{person.roleLabel}</p>
            )}
            {person.bio && <p className="mt-2 type-support text-ink">{person.bio}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
