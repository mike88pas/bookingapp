import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';
import { AlertCircle, Check } from 'lucide-react';

/** Id opisu pola (podpowiedź albo błąd) — cel `aria-describedby`. */
const descriptionId = (id: string) => `${id}-opis`;

interface FieldFrameProps {
  id: string;
  label: string;
  /** Dopisek „(opcjonalnie)" w etykiecie. */
  optional?: boolean;
  /** Podpowiedź pod polem; błąd ją zastępuje. */
  hint?: ReactNode;
  error?: string;
  /** Element po prawej stronie linii pod polem, np. licznik znaków. */
  aside?: ReactNode;
  children: ReactNode;
}

/** Komunikat błędu pola: ikona i tekst w kolorze `danger`. */
export function FieldError({ id, children }: { id?: string; children: string }) {
  return (
    <p id={id} className="flex items-start gap-1.5 type-support text-danger">
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** Etykieta nad polem i linia pod polem (podpowiedź albo błąd). */
function FieldFrame({ id, label, optional, hint, error, aside, children }: FieldFrameProps) {
  const hasDescription = Boolean(error || hint || aside);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block type-support font-medium text-ink">
        {label}
        {optional && <span className="font-normal text-muted"> (opcjonalnie)</span>}
      </label>
      {children}
      {hasDescription && (
        <div className="mt-1.5 flex items-start justify-between gap-3">
          <div id={descriptionId(id)} className="min-w-0">
            {error ? (
              <FieldError>{error}</FieldError>
            ) : (
              hint && <p className="type-support text-muted">{hint}</p>
            )}
          </div>
          {aside}
        </div>
      )}
    </div>
  );
}

/** Wspólny wygląd pola: 48 px, obrys `line-strong`, przy błędzie 2 px `danger`. */
const control = (error: string | undefined) =>
  `w-full scroll-mt-4 rounded-control bg-surface type-body text-ink placeholder:text-muted ${
    error ? 'border-2 border-danger' : 'border border-line-strong'
  }`;

const describedBy = (id: string, props: Pick<FieldFrameProps, 'hint' | 'error' | 'aside'>) =>
  props.error || props.hint || props.aside ? descriptionId(id) : undefined;

type FrameOptions = Omit<FieldFrameProps, 'children'>;

interface TextFieldProps
  extends FrameOptions,
    Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className'> {
  /** Stały, nieedytowalny przedrostek w polu, np. „+48". */
  prefix?: string;
}

/**
 * Pole tekstowe z widoczną etykietą. Tekst 16 px (iOS nie powiększa ekranu
 * przy fokusie), błąd powiązany z polem przez `aria-describedby`.
 */
export function TextField({
  id,
  label,
  optional,
  hint,
  error,
  aside,
  prefix,
  ...input
}: TextFieldProps) {
  const frame = { id, label, optional, hint, error, aside };
  const aria = {
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy(id, frame),
  };

  return (
    <FieldFrame {...frame}>
      {prefix ? (
        <div
          className={`flex h-action items-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus ${control(error)}`}
        >
          <span aria-hidden="true" className="pr-2 pl-3 type-numeric text-muted select-none">
            {prefix}
          </span>
          <input
            id={id}
            {...aria}
            {...input}
            className="h-full min-w-0 flex-1 rounded-r-control bg-transparent pr-3 type-body type-numeric text-ink outline-none"
          />
        </div>
      ) : (
        <input id={id} {...aria} {...input} className={`h-action px-3 ${control(error)}`} />
      )}
    </FieldFrame>
  );
}

interface TextAreaFieldProps
  extends FrameOptions,
    Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'className'> {}

/** Pole wielowierszowe (uwaga dla salonu). */
export function TextAreaField({
  id,
  label,
  optional,
  hint,
  error,
  aside,
  ...textarea
}: TextAreaFieldProps) {
  const frame = { id, label, optional, hint, error, aside };
  return (
    <FieldFrame {...frame}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, frame)}
        {...textarea}
        className={`block min-h-20 resize-y px-3 py-2.5 ${control(error)}`}
      />
    </FieldFrame>
  );
}

interface ConsentFieldProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  /** Treść zgody (z odnośnikiem do informacji o danych). */
  children: ReactNode;
}

/**
 * Wymagana zgoda: cały wiersz jest klikalny, pole 24×24 px z obrysem
 * `line-strong`, zaznaczone — wypełnienie `action` i znak wyboru.
 */
export function ConsentField({ id, checked, onChange, error, children }: ConsentFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="flex min-h-touch cursor-pointer items-start gap-3">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? descriptionId(id) : undefined}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={`mt-0.5 flex size-6 shrink-0 scroll-mt-4 items-center justify-center rounded-md peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus ${
            checked
              ? 'border border-action bg-action text-on-action'
              : error
                ? 'border-2 border-danger bg-surface'
                : 'border border-line-strong bg-surface'
          }`}
        >
          {checked && <Check className="size-4" aria-hidden="true" />}
        </span>
        <span className="min-w-0 type-support text-ink">{children}</span>
      </label>
      {error && (
        <div className="mt-1.5">
          <FieldError id={descriptionId(id)}>{error}</FieldError>
        </div>
      )}
    </div>
  );
}
