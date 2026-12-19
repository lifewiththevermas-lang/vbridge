import { EnglishAccent, EnglishLocale } from '../types';

export interface EnglishAccentOption {
  value: EnglishAccent;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
}

export const ENGLISH_ACCENT_OPTIONS: EnglishAccentOption[] = [
  {
    value: 'auto',
    label: 'Auto',
    shortLabel: 'Auto',
    badge: 'Detect',
    description: 'Uses your browser locale (en-IN, en-GB, en-AU, or en-US)',
  },
  {
    value: 'en-US',
    label: 'US',
    shortLabel: 'US',
    badge: 'en-US',
    description: 'American English (gas, apartment, check, takeout)',
  },
  {
    value: 'en-IN',
    label: 'India',
    shortLabel: 'IN',
    badge: 'en-IN',
    description: 'Indian English (petrol, prepone, lift, flat, cheque)',
  },
  {
    value: 'en-GB',
    label: 'UK',
    shortLabel: 'UK',
    badge: 'en-GB',
    description: 'British English (flat, queue, takeaway, lift, chemist)',
  },
  {
    value: 'en-AU',
    label: 'Australia',
    shortLabel: 'AU',
    badge: 'en-AU',
    description: 'Australian English (mate, petrol, takeaway, arvo, servo)',
  },
];

export function detectDeviceEnglishLocale(): EnglishLocale {
  if (typeof navigator === 'undefined') return 'en-US';
  const candidates = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
  ].filter(Boolean);

  for (const raw of candidates) {
    const lower = raw.toLowerCase();
    if (lower.startsWith('en-in')) return 'en-IN';
    if (lower.startsWith('en-gb') || lower.startsWith('en-uk') || lower.startsWith('en-ie')) {
      return 'en-GB';
    }
    if (lower.startsWith('en-au') || lower.startsWith('en-nz')) return 'en-AU';
    if (lower.startsWith('en-us') || lower.startsWith('en-ca')) return 'en-US';
  }
  return 'en-US';
}

export function resolveEnglishLocale(accent: EnglishAccent): EnglishLocale {
  if (accent === 'auto') return detectDeviceEnglishLocale();
  return accent;
}

export function getEnglishAccentLabel(locale: EnglishLocale): string {
  switch (locale) {
    case 'en-IN':
      return 'Indian English';
    case 'en-GB':
      return 'British English';
    case 'en-AU':
      return 'Australian English';
    case 'en-US':
    default:
      return 'US English';
  }
}
