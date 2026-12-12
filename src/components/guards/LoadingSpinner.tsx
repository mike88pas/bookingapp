export function LoadingSpinner({ label = 'Wczytywanie…' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen flex flex-col items-center justify-center gap-3"
    >
      <div className="w-8 h-8 border-4 border-line border-t-accent rounded-pill animate-spin" />
      <span className="text-sm text-muted">{label}</span>
    </div>
  );
}
