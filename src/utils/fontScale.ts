export type FontScaleMode = '90' | '100' | '115';

export const FONT_SCALE_STORAGE_KEY = 'sip_exsnco_font_scale';

export const FONT_SCALE_OPTIONS: ReadonlyArray<{
  value: FontScaleMode;
  label: string;
  description: string;
}> = [
  { value: '90', label: 'A-', description: 'Perkecil font (90%)' },
  { value: '100', label: 'A', description: 'Ukuran font normal (100%)' },
  { value: '115', label: 'A+', description: 'Perbesar font (115%)' },
];

export function readStoredFontScale(): FontScaleMode {
  if (typeof window === 'undefined') return '100';
  try {
    const saved = window.localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    if (saved === '90' || saved === '100' || saved === '115') {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return '100';
}

export function applyFontScale(scale: FontScaleMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.style.fontSize = `${scale}%`;
    document.documentElement.dataset.fontScale = scale;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FONT_SCALE_STORAGE_KEY, scale);
    } catch {
      // Ignore storage write errors
    }
  }
}
