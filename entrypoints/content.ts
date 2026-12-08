import { browser } from 'wxt/browser';
import { MetadataStore } from '../src/cache';
import { decideAccount, type FilterDecision } from '../src/decision';
import { getSettings } from '../src/settings';
import type { BridgeMessage, Diagnostics, Settings, SocialList, UserMetadata } from '../src/types';

const CONTAINER_SELECTOR = [
  'article[data-testid="tweet"]',
  '[data-testid="UserCell"]',
  '[data-testid="HoverCard"]',
  '[data-testid="UserName"]',
].join(',');
const SOURCE = 'x-account-age-filter';
const RESERVED_PATHS = new Set([
  'about', 'communities', 'compose', 'explore', 'followers', 'followers_you_follow',
  'following', 'hashtag', 'home', 'i', 'intent', 'jobs', 'likes', 'lists', 'login',
  'logout', 'media', 'messages', 'notifications', 'premium', 'privacy', 'search',
  'settings', 'signup', 'spaces', 'status', 'tos', 'verified_followers',
]);

interface ContainerState {
  signature: string;
  overridden: boolean;
  hidden: boolean;
  placeholder?: HTMLElement;
}

export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_start',
  main() {
    void start();
  },
});

async function start(): Promise<void> {
  const store = new MetadataStore();
  const states = new WeakMap<Element, ContainerState>();
  const pendingMessages: BridgeMessage[] = [];
  let ready = false;
  let settings: Settings;
  let scanQueued = false;
  let diagnostics: Diagnostics = { scanned: 0, classified: 0, hidden: 0, unknown: 0, cachedUsers: 0 };

  const scheduleScan = () => {
    if (scanQueued || !ready) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      scan();
    });
  };

  const receiveMetadata = (message: BridgeMessage) => {
    if (!ready) {
      pendingMessages.push(message);
      return;
    }
    if (store.ingest(message.users, message.socialList)) {
      diagnostics.lastMetadataAt = Date.now();
      diagnostics.cachedUsers = store.size;
      scheduleScan();
    }
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const message = parseBridgeMessage(event.data);
    if (message) receiveMetadata(message);
  });

  [settings] = await Promise.all([getSettings(), store.load()]);
  diagnostics.cachedUsers = store.size;
  ready = true;
  for (const message of pendingMessages.splice(0)) receiveMetadata(message);

  const style = document.createElement('style');
  style.textContent = `
    .x-age-filter-hidden { display: none !important; }
    .x-age-filter-placeholder {
      box-sizing: border-box;
      margin: 8px 16px;
      padding: 12px 16px;
      border: 1px solid rgb(207, 217, 222);
      border-radius: 14px;
      color: rgb(15, 20, 25);
      background: rgb(247, 249, 249);
      font: 14px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .x-age-filter-placeholder button {
      margin-left: 12px;
      border: 0;
      padding: 4px 8px;
      color: rgb(29, 155, 240);
      background: transparent;
      cursor: pointer;
      font: inherit;
    }
    @media (prefers-color-scheme: dark) {
      .x-age-filter-placeholder {
        border-color: rgb(47, 51, 54);
        color: rgb(231, 233, 234);
        background: rgb(22, 24, 28);
      }
    }
  `;
  document.documentElement.append(style);

  const scan = () => {
    const viewerLink = document.querySelector<HTMLAnchorElement>('a[data-testid="AppTabBar_Profile_Link"]');
    const viewerHandle = viewerLink ? handleFromHref(viewerLink.href) : undefined;
    store.setViewerHandle(viewerHandle);

    const elements = [...document.querySelectorAll<HTMLElement>(CONTAINER_SELECTOR)]
      .filter((element) => !element.parentElement?.closest(CONTAINER_SELECTOR));
    diagnostics = {
      scanned: elements.length,
      classified: 0,
      hidden: 0,
      unknown: 0,
      cachedUsers: store.size,
      lastMetadataAt: diagnostics.lastMetadataAt,
    };

    for (const element of elements) {
      const handles = handlesFor(element);
      const signature = handles.map((handle) => handle.toLowerCase()).sort().join(',');
      let state = states.get(element);
      if (!state || state.signature !== signature) {
        state?.placeholder?.remove();
        element.classList.remove('x-age-filter-hidden');
        state = { signature, overridden: false, hidden: false };
        states.set(element, state);
      }
      if (handles.length === 0) {
        applyDecision(element, state, { action: 'show', reason: 'unknown-age' });
        continue;
      }

      let decision: FilterDecision = { action: 'show', reason: 'old-enough' };
      let hasUnknown = false;
      for (const handle of handles) {
        const profile = store.getByHandle(handle);
        if (profile?.id === store.viewerId || settings.allowlist.includes(handle.toLowerCase())) {
          continue;
        }
        const current = decideAccount(profile, settings);
        if (current.reason === 'unknown-age') hasUnknown = true;
        if (current.action === 'hide') {
          decision = current;
          break;
        }
      }
      if (hasUnknown) diagnostics.unknown += 1;
      else diagnostics.classified += 1;
      applyDecision(element, state, decision);
    }
    diagnostics.hidden = elements.filter((element) => states.get(element)?.hidden).length;
  };

  const applyDecision = (element: HTMLElement, state: ContainerState, decision: FilterDecision) => {
    const hidden = settings.enabled && decision.action === 'hide' && !state.overridden;
    element.classList.toggle('x-age-filter-hidden', hidden);
    state.hidden = hidden;

    if (!hidden || !settings.showPlaceholders) {
      state.placeholder?.remove();
      state.placeholder = undefined;
      return;
    }
    if (state.placeholder) return;

    const placeholder = document.createElement('div');
    placeholder.className = 'x-age-filter-placeholder';
    const text = document.createElement('span');
    text.textContent = decision.reason === 'unknown-age'
      ? 'Account age unavailable.'
      : `Hidden: account is ${decision.ageDays ?? 0} days old.`;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Show anyway';
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      state.overridden = true;
      applyDecision(element, state, decision);
      diagnostics.hidden = Math.max(0, diagnostics.hidden - 1);
    });
    placeholder.append(text, button);
    element.before(placeholder);
    state.placeholder = placeholder;
  };

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('popstate', scheduleScan);
  window.addEventListener('hashchange', scheduleScan);
  document.addEventListener('DOMContentLoaded', scheduleScan, { once: true });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.settings) {
      void getSettings().then((updated) => {
        settings = updated;
        scheduleScan();
      });
    }
    if (area === 'local' && changes.metadataCache && !changes.metadataCache.newValue) {
      void store.load().then(scheduleScan);
    }
  });

  browser.runtime.onMessage.addListener((message: unknown) => {
    if (!message || typeof message !== 'object') return undefined;
    const type = (message as { type?: unknown }).type;
    if (type === 'age-filter:get-diagnostics') return diagnostics;
    if (type === 'age-filter:rescan') {
      scheduleScan();
      return diagnostics;
    }
    return undefined;
  });

  scheduleScan();
}

function handlesFor(element: HTMLElement): string[] {
  const handles = new Set<string>();
  const anchors = element.querySelectorAll<HTMLAnchorElement>([
    '[data-testid="User-Name"] a[href]',
    '[data-testid="UserName"] a[href]',
    '[data-testid="socialContext"] a[href]',
  ].join(','));
  for (const anchor of anchors) {
    const handle = handleFromHref(anchor.href);
    if (handle) handles.add(handle);
  }
  if (handles.size === 0 && element.dataset.testid === 'UserName') {
    const handle = handleFromHref(location.href);
    if (handle) handles.add(handle);
  }
  return [...handles];
}

function handleFromHref(href: string): string | undefined {
  try {
    const url = new URL(href, location.href);
    if (url.origin !== 'https://x.com') return undefined;
    const candidate = url.pathname.split('/').filter(Boolean)[0]?.toLowerCase();
    if (!candidate || RESERVED_PATHS.has(candidate) || !/^[a-z0-9_]{1,15}$/.test(candidate)) {
      return undefined;
    }
    return candidate;
  } catch {
    return undefined;
  }
}

function parseBridgeMessage(value: unknown): BridgeMessage | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const input = value as Partial<BridgeMessage>;
  if (input.source !== SOURCE || input.type !== 'metadata' || !Array.isArray(input.users)) {
    return undefined;
  }
  const users = input.users.map(parseUser).filter((user): user is UserMetadata => Boolean(user));
  if (users.length === 0) return undefined;
  return { source: SOURCE, type: 'metadata', users, socialList: parseSocialList(input.socialList) };
}

function parseUser(value: unknown): UserMetadata | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const input = value as Partial<UserMetadata>;
  if (typeof input.id !== 'string' || !/^\d+$/.test(input.id)
    || typeof input.handle !== 'string' || !/^[a-zA-Z0-9_]{1,15}$/.test(input.handle)
    || (input.createdAt !== undefined
      && (typeof input.createdAt !== 'string' || !Number.isFinite(Date.parse(input.createdAt))))) {
    return undefined;
  }
  return {
    id: input.id,
    handle: input.handle,
    createdAt: input.createdAt,
    followersCount: finiteNumber(input.followersCount),
    followingCount: finiteNumber(input.followingCount),
    updatedAt: Date.now(),
  };
}

function parseSocialList(value: unknown): SocialList | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const input = value as Partial<SocialList>;
  if ((input.kind !== 'followers' && input.kind !== 'following' && input.kind !== 'followersYouKnow')
    || typeof input.subjectId !== 'string' || !/^\d+$/.test(input.subjectId)
    || !Array.isArray(input.userIds)) {
    return undefined;
  }
  return {
    kind: input.kind,
    subjectId: input.subjectId,
    userIds: input.userIds.filter((id): id is string => typeof id === 'string' && /^\d+$/.test(id)),
    complete: input.complete === true,
  };
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
