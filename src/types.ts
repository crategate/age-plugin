export type AgeUnit = 'days' | 'months' | 'years';
export type UnknownAgePolicy = 'show' | 'hide';

export interface Settings {
  enabled: boolean;
  minimumAge: number;
  ageUnit: AgeUnit;
  minimumMutualFollowers: number;
  minimumMutualFollowing: number;
  allowlist: string[];
  showPlaceholders: boolean;
  unknownAge: UnknownAgePolicy;
}

export interface UserMetadata {
  id: string;
  handle: string;
  createdAt?: string;
  followersCount?: number;
  followingCount?: number;
  updatedAt: number;
}

export interface StoredUserMetadata extends UserMetadata {
  mutualFollowers: number;
  mutualFollowersComplete: boolean;
  mutualFollowing: number;
  mutualFollowingComplete: boolean;
}

export type SocialListKind = 'followers' | 'following' | 'followersYouKnow';

export interface SocialList {
  kind: SocialListKind;
  subjectId: string;
  userIds: string[];
  complete: boolean;
}

export interface BridgeMessage {
  source: 'x-account-age-filter';
  type: 'metadata';
  users: UserMetadata[];
  socialList?: SocialList;
}

export interface CacheData {
  users: Record<string, StoredUserMetadata>;
  followers: Record<string, string[]>;
  followersComplete: Record<string, boolean>;
  following: Record<string, string[]>;
  followingComplete: Record<string, boolean>;
  followersYouKnow: Record<string, string[]>;
  followersYouKnowComplete: Record<string, boolean>;
  viewerId?: string;
}

export interface Diagnostics {
  scanned: number;
  classified: number;
  hidden: number;
  unknown: number;
  cachedUsers: number;
  lastMetadataAt?: number;
}
