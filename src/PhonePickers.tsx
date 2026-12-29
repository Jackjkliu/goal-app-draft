// The iPhone app will need Apple's own pickers here. Until then only the web has them.
export const hasPickers = false;
export function ColorInput(_: { label: string; value: string; set: (color: string) => void }) {
  return null;
}
export function DateInput(_: { label: string; value?: string; min: string; set: (day?: string) => void }) {
  return null;
}
