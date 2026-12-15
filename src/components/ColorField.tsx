import { useEffect, useState } from 'react';

interface ColorFieldProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  ariaLabel?: string;
  layout?: 'inline' | 'stacked';
}

const normalizeHex = (value: string) => {
  const clean = value.trim().replace(/^#/, '');
  return /^[0-9a-fA-F]{6}$/.test(clean) ? `#${clean.toUpperCase()}` : null;
};

export function ColorField({
  value,
  onChange,
  className = 'w-8 h-8 rounded-lg border border-[var(--cs-border)] bg-transparent p-0.5 cursor-pointer',
  ariaLabel = 'Выбрать цвет',
  layout = 'inline',
}: ColorFieldProps) {
  const [draft, setDraft] = useState(value.toUpperCase());

  useEffect(() => {
    setDraft(value.toUpperCase());
  }, [value]);

  const handleTextChange = (next: string) => {
    const cleaned = next.replace(/[^#0-9a-fA-F]/g, '').slice(0, 7);
    setDraft(cleaned.toUpperCase());
    const normalized = normalizeHex(cleaned);
    if (normalized) onChange(normalized);
  };

  const normalizedValue = normalizeHex(value) ?? '#000000';

  return (
    <div
      className={layout === 'stacked'
        ? 'flex w-full min-w-0 flex-col items-center justify-center gap-1'
        : 'inline-flex min-w-0 flex-wrap items-center justify-center gap-1'}
      onClick={(event) => event.stopPropagation()}
    >
      <input
        type="color"
        aria-label={ariaLabel}
        value={normalizedValue}
        onChange={(event) => onChange(event.target.value.toUpperCase())}
        className={className}
      />
      <input
        type="text"
        inputMode="text"
        autoCapitalize="characters"
        spellCheck={false}
        aria-label={`${ariaLabel}: HEX`}
        value={draft}
        onChange={(event) => handleTextChange(event.target.value)}
        onBlur={() => setDraft(normalizeHex(draft) ?? normalizedValue)}
        placeholder="#047A5A"
        maxLength={7}
        className={`${layout === 'stacked' ? 'w-full max-w-[104px]' : 'w-[72px]'} min-w-0 rounded-md border border-[var(--cs-border)] bg-[var(--cs-surface)] px-1.5 py-1 font-mono text-[11px] uppercase text-[var(--cs-text)] outline-none focus:border-[var(--cs-accent)]`}
      />
    </div>
  );
}
