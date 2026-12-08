import type { Settings, StoredUserMetadata } from './types';

export type FilterDecision =
  | { action: 'show'; reason: 'old-enough' | 'allowlisted' | 'mutual-exception' | 'own-account' }
  | { action: 'hide'; reason: 'young' | 'unknown-age'; ageDays?: number }
  | { action: 'show'; reason: 'unknown-age' };

export function decideAccount(
  profile: StoredUserMetadata | undefined,
  settings: Settings,
  now = new Date(),
): FilterDecision {
  if (profile && settings.allowlist.includes(profile.handle.toLowerCase())) {
    return { action: 'show', reason: 'allowlisted' };
  }

  const createdAt = profile?.createdAt ? Date.parse(profile.createdAt) : Number.NaN;
  if (!Number.isFinite(createdAt)) {
    return settings.unknownAge === 'hide'
      ? { action: 'hide', reason: 'unknown-age' }
      : { action: 'show', reason: 'unknown-age' };
  }

  const cutoff = ageCutoff(settings, now).getTime();
  if (createdAt <= cutoff) {
    return { action: 'show', reason: 'old-enough' };
  }

  if (settings.minimumMutualFollowers > 0
    && (profile?.mutualFollowers ?? 0) >= settings.minimumMutualFollowers) {
    return { action: 'show', reason: 'mutual-exception' };
  }
  if (settings.minimumMutualFollowing > 0
    && (profile?.mutualFollowing ?? 0) >= settings.minimumMutualFollowing) {
    return { action: 'show', reason: 'mutual-exception' };
  }

  return {
    action: 'hide',
    reason: 'young',
    ageDays: Math.max(0, Math.floor((now.getTime() - createdAt) / 86400000)),
  };
}

export function ageCutoff(settings: Settings, now = new Date()): Date {
  const cutoff = new Date(now);
  if (settings.ageUnit === 'days') {
    cutoff.setUTCDate(cutoff.getUTCDate() - settings.minimumAge);
  } else if (settings.ageUnit === 'months') {
    cutoff.setUTCMonth(cutoff.getUTCMonth() - settings.minimumAge);
  } else {
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - settings.minimumAge);
  }
  return cutoff;
}
