import type { Settings } from './types';
import { browser } from 'wxt/browser';

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  minimumAge: 30,
  ageUnit: 'days',
  minimumMutualFollowers: 0,
  minimumMutualFollowing: 0,
  allowlist: [],
  showPlaceholders: true,
  unknownAge: 'show',
};

const SETTINGS_KEY = 'settings';

export async function getSettings(): Promise<Settings> {
  const result = await browser.storage.sync.get(SETTINGS_KEY);
  return sanitizeSettings(result[SETTINGS_KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await browser.storage.sync.set({ [SETTINGS_KEY]: sanitizeSettings(settings) });
}

export function sanitizeSettings(value: unknown): Settings {
  const input = value && typeof value === 'object'
    ? value as Partial<Settings>
    : {};
  const ageUnit = input.ageUnit === 'months' || input.ageUnit === 'years'
    ? input.ageUnit
    : 'days';

  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_SETTINGS.enabled,
    minimumAge: boundedNumber(input.minimumAge, 0, 36500, DEFAULT_SETTINGS.minimumAge),
    ageUnit,
    minimumMutualFollowers: boundedNumber(input.minimumMutualFollowers, 0, 1000000, 0),
    minimumMutualFollowing: boundedNumber(input.minimumMutualFollowing, 0, 1000000, 0),
    allowlist: Array.isArray(input.allowlist)
      ? [...new Set(input.allowlist.filter((item): item is string => typeof item === 'string')
        .map(normalizeHandle)
        .filter(Boolean))]
      : [],
    showPlaceholders: typeof input.showPlaceholders === 'boolean'
      ? input.showPlaceholders
      : DEFAULT_SETTINGS.showPlaceholders,
    unknownAge: input.unknownAge === 'hide' ? 'hide' : 'show',
  };
}

export function normalizeHandle(value: string): string {
  const trimmed = value.trim();
  try {
    const url = new URL(trimmed);
    if (url.hostname === 'x.com' || url.hostname.endsWith('.x.com')) {
      return normalizeHandle(url.pathname.split('/')[1] ?? '');
    }
  } catch {
  }
  return trimmed.replace(/^@/, '').replace(/\/$/, '').toLowerCase();
}

function boundedNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.floor(value)))
    : fallback;
}
