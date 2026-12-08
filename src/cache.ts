import { browser } from 'wxt/browser';
import type { CacheData, SocialList, StoredUserMetadata, UserMetadata } from './types';

const CACHE_KEY = 'metadataCache';
const MAX_FOLLOWING_LISTS = 25;
const MAX_LIST_IDS = 25000;

export class MetadataStore {
  private data: CacheData = emptyCache();
  private handleIndex = new Map<string, string>();
  private saveTimer?: ReturnType<typeof setTimeout>;
  private viewerHandle?: string;

  async load(): Promise<void> {
    const stored = await browser.storage.local.get(CACHE_KEY);
    this.data = sanitizeCache(stored[CACHE_KEY]);
    this.reindex();
  }

  get size(): number {
    return Object.keys(this.data.users).length;
  }

  get viewerId(): string | undefined {
    return this.data.viewerId;
  }

  getByHandle(handle: string): StoredUserMetadata | undefined {
    const id = this.handleIndex.get(handle.toLowerCase());
    return id ? this.data.users[id] : undefined;
  }

  setViewerHandle(handle: string | undefined): boolean {
    const normalized = handle?.toLowerCase();
    if (!normalized || normalized === this.viewerHandle) return false;
    this.viewerHandle = normalized;
    const id = this.handleIndex.get(normalized);
    if (id === this.data.viewerId) return false;

    if (this.data.viewerId) {
      this.data.followers = {};
      this.data.followersComplete = {};
      this.data.following = {};
      this.data.followingComplete = {};
      this.data.followersYouKnow = {};
      this.data.followersYouKnowComplete = {};
      for (const user of Object.values(this.data.users)) {
        user.mutualFollowers = 0;
        user.mutualFollowersComplete = false;
        user.mutualFollowing = 0;
        user.mutualFollowingComplete = false;
      }
    }
    this.data.viewerId = id;
    this.recalculateSocialCounts();
    this.scheduleSave();
    return true;
  }

  ingest(users: UserMetadata[], socialList?: SocialList): boolean {
    let changed = false;
    for (const incoming of users) {
      const existing = this.data.users[incoming.id];
      if (existing) {
        if (existing.handle !== incoming.handle
          || (!existing.createdAt && incoming.createdAt)
          || incoming.followersCount !== undefined
          || incoming.followingCount !== undefined) {
          this.data.users[incoming.id] = {
            ...existing,
            ...incoming,
            createdAt: existing.createdAt ?? incoming.createdAt,
            mutualFollowers: existing.mutualFollowers,
            mutualFollowersComplete: existing.mutualFollowersComplete,
            mutualFollowing: existing.mutualFollowing,
            mutualFollowingComplete: existing.mutualFollowingComplete,
          };
          changed = true;
        }
      } else {
        this.data.users[incoming.id] = {
          ...incoming,
          mutualFollowers: 0,
          mutualFollowersComplete: false,
          mutualFollowing: 0,
          mutualFollowingComplete: false,
        };
        changed = true;
      }
    }
    if (changed) this.reindex();
    if (this.viewerHandle && !this.data.viewerId) {
      const id = this.handleIndex.get(this.viewerHandle);
      if (id) {
        this.data.viewerId = id;
        changed = true;
      }
    }
    if (socialList && this.ingestSocialList(socialList)) changed = true;
    if (changed) {
      this.recalculateSocialCounts();
      this.scheduleSave();
    }
    return changed;
  }

  async clear(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.data = emptyCache();
    this.handleIndex.clear();
    await browser.storage.local.remove(CACHE_KEY);
  }

  private ingestSocialList(list: SocialList): boolean {
    if (list.kind === 'followersYouKnow') {
      if (!this.data.viewerId) return false;
      const previous = new Set(this.data.followersYouKnow[list.subjectId] ?? []);
      for (const id of list.userIds) previous.add(id);
      this.data.followersYouKnow[list.subjectId] = [...previous].slice(0, MAX_LIST_IDS);
      this.data.followersYouKnowComplete[list.subjectId] = previous.size <= MAX_LIST_IDS
        && ((this.data.followersYouKnowComplete[list.subjectId] ?? false) || list.complete);
      return true;
    }

    if (list.kind === 'followers' && list.subjectId !== this.data.viewerId) return false;
    if (list.kind === 'following' && list.subjectId !== this.data.viewerId) {
      const existingKeys = Object.keys(this.data.following);
      if (!existingKeys.includes(list.subjectId) && existingKeys.length >= MAX_FOLLOWING_LISTS) {
        const oldest = existingKeys.find((key) => key !== this.data.viewerId);
        if (oldest) {
          delete this.data.following[oldest];
          delete this.data.followingComplete[oldest];
        }
      }
    }

    const ids = list.kind === 'followers' ? this.data.followers : this.data.following;
    const complete = list.kind === 'followers' ? this.data.followersComplete : this.data.followingComplete;
    const merged = new Set(ids[list.subjectId] ?? []);
    for (const id of list.userIds) merged.add(id);
    const truncated = merged.size > MAX_LIST_IDS;
    ids[list.subjectId] = [...merged].slice(0, MAX_LIST_IDS);
    complete[list.subjectId] = !truncated && (complete[list.subjectId] || list.complete);
    return true;
  }

  private recalculateSocialCounts(): void {
    const viewerId = this.data.viewerId;
    if (!viewerId) return;
    for (const [targetId, mutualIds] of Object.entries(this.data.followersYouKnow)) {
      const target = this.data.users[targetId];
      if (!target) continue;
      target.mutualFollowers = mutualIds.length;
      target.mutualFollowersComplete = this.data.followersYouKnowComplete[targetId] ?? false;
    }
    const viewerFollowers = new Set(this.data.followers[viewerId] ?? []);
    const viewerFollowersComplete = this.data.followersComplete[viewerId] ?? false;
    for (const [targetId, following] of Object.entries(this.data.following)) {
      const target = this.data.users[targetId];
      if (!target || targetId === viewerId) continue;
      target.mutualFollowing = following.filter((id) => viewerFollowers.has(id)).length;
      target.mutualFollowingComplete = viewerFollowersComplete
        && (this.data.followingComplete[targetId] ?? false);
    }
  }

  private reindex(): void {
    this.handleIndex.clear();
    for (const user of Object.values(this.data.users)) {
      this.handleIndex.set(user.handle.toLowerCase(), user.id);
    }
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(async () => {
      try {
        await browser.storage.local.set({ [CACHE_KEY]: this.data });
      } catch {
      }
    }, 250);
  }
}

function emptyCache(): CacheData & { viewerId?: string } {
  return {
    users: {},
    followers: {},
    followersComplete: {},
    following: {},
    followingComplete: {},
    followersYouKnow: {},
    followersYouKnowComplete: {},
  };
}

function sanitizeCache(value: unknown): CacheData & { viewerId?: string } {
  if (!value || typeof value !== 'object') return emptyCache();
  const input = value as Partial<CacheData> & { viewerId?: unknown };
  return {
    users: isRecord(input.users) ? input.users as Record<string, StoredUserMetadata> : {},
    followers: isRecord(input.followers) ? input.followers as Record<string, string[]> : {},
    followersComplete: isRecord(input.followersComplete) ? input.followersComplete as Record<string, boolean> : {},
    following: isRecord(input.following) ? input.following as Record<string, string[]> : {},
    followingComplete: isRecord(input.followingComplete) ? input.followingComplete as Record<string, boolean> : {},
    followersYouKnow: isRecord(input.followersYouKnow) ? input.followersYouKnow as Record<string, string[]> : {},
    followersYouKnowComplete: isRecord(input.followersYouKnowComplete) ? input.followersYouKnowComplete as Record<string, boolean> : {},
    viewerId: typeof input.viewerId === 'string' ? input.viewerId : undefined,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
