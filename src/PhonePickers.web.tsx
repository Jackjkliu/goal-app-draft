import type { CSSProperties } from 'react';

// Invisible inputs laid over our own buttons, so a tap opens the phone's own picker.
const cover: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  margin: 0,
  padding: 0,
  border: 0,
  opacity: 0,
  cursor: 'pointer',
  // Smaller text makes iPhones zoom in on focus.
  fontSize: 16,
};
export const hasPickers = true;

export function ColorInput({ label, value, set }: { label: string; value: string; set: (color: string) => void }) {
  return <input type="color" aria-label={label} value={value} onChange={(e) => set(e.target.value)} style={cover} />;
}

export function DateInput({
  label,
  value,
  min,
  set,
}: {
  label: string;
  value?: string;
  min: string;
  set: (day?: string) => void;
}) {
  return (
    <input
      type="date"
      aria-label={label}
      value={value ?? ''}
      min={min}
      onChange={(e) => set(e.target.value || undefined)}
      onClick={(e) => {
        // Computers only open the calendar from its small icon, which is hidden here.
        try {
          e.currentTarget.showPicker();
        } catch {
          // Phones open it by themselves.
        }
      }}
      style={cover}
    />
  );
}
