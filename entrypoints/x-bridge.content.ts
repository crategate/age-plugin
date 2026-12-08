import type { BridgeMessage, SocialListKind, UserMetadata } from '../src/types';

const BRIDGE_FLAG = '__xAccountAgeFilterBridgeInstalled';
const SOURCE = 'x-account-age-filter';

export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    const globalWindow = window as typeof window & { [BRIDGE_FLAG]?: boolean };
    if (globalWindow[BRIDGE_FLAG]) return;
    globalWindow[BRIDGE_FLAG] = true;

    const originalFetch = window.fetch;
    window.fetch = async function (...args) {
      const response = await originalFetch.apply(this, args);
      const [input, init] = args;
      const url = requestUrl(input);
      if (url && isGraphqlUrl(url)) {
        void response.clone().json().then((json) => {
          inspectPayload(url, json, requestBody(init));
        }).catch(() => undefined);
      }
      return response;
    };

    const requests = new WeakMap<XMLHttpRequest, { url: string; body?: unknown }>();
    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null,
    ) {
      requests.set(this, { url: new URL(String(url), location.href).href });
      return originalOpen.call(this, method, url, async ?? true, username ?? null, password ?? null);
    };
    const originalSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body) {
      const request = requests.get(this);
      if (request && isGraphqlUrl(request.url)) {
        request.body = body;
        this.addEventListener('load', () => {
          if (this.responseType !== '' && this.responseType !== 'text') return;
          try {
            inspectPayload(request.url, JSON.parse(this.responseText), request.body);
          } catch {
          }
        });
      }
      return originalSend.call(this, body);
    };
  },
});

function requestUrl(input: RequestInfo | URL): string | undefined {
  if (input instanceof Request) return input.url;
  return new URL(String(input), location.href).href;
}

function requestBody(init?: RequestInit): unknown {
  return typeof init?.body === 'string' ? init.body : undefined;
}

function isGraphqlUrl(url: string): boolean {
  const parsed = new URL(url);
  return parsed.origin === 'https://x.com' && parsed.pathname.startsWith('/i/api/graphql/');
}

function inspectPayload(url: string, payload: unknown, body?: unknown): void {
  const users: UserMetadata[] = [];
  const seen = new Set<string>();
  walk(payload, (node) => {
    const user = readUser(node);
    if (user && !seen.has(user.id)) {
      seen.add(user.id);
      users.push(user);
    }
  });
  if (users.length === 0) return;

  const message: BridgeMessage = {
    source: SOURCE,
    type: 'metadata',
    users,
  };
  const operation = new URL(url).pathname.split('/').pop();
  const kind = socialKind(operation);
  const subjectId = socialSubject(url, body);
  if (kind && subjectId) {
    message.socialList = {
      kind,
      subjectId,
      userIds: users.map((user) => user.id),
      complete: !hasBottomCursor(payload),
    };
  }
  window.postMessage(message, location.origin);
}

function readUser(node: Record<string, unknown>): UserMetadata | undefined {
  const legacy = objectValue(node.legacy);
  const core = objectValue(node.core);
  const id = stringValue(node.rest_id) ?? stringValue(node.id_str) ?? stringValue(legacy?.id_str);
  const handle = stringValue(legacy?.screen_name) ?? stringValue(core?.screen_name);
  if (!id || !handle) return undefined;

  const createdAt = stringValue(legacy?.created_at) ?? stringValue(core?.created_at);
  const validCreatedAt = createdAt && Number.isFinite(Date.parse(createdAt)) ? createdAt : undefined;

  return {
    id,
    handle,
    createdAt: validCreatedAt,
    followersCount: numberValue(legacy?.followers_count),
    followingCount: numberValue(legacy?.friends_count),
    updatedAt: Date.now(),
  };
}

function walk(payload: unknown, visit: (node: Record<string, unknown>) => void): void {
  let visited = 0;
  const stack: Array<{ value: unknown; depth: number }> = [{ value: payload, depth: 0 }];
  while (stack.length > 0 && visited < 200000) {
    const current = stack.pop();
    if (!current) break;
    visited += 1;
    if (!current.value || typeof current.value !== 'object' || current.depth > 40) continue;
    if (Array.isArray(current.value)) {
      for (const item of current.value) {
        stack.push({ value: item, depth: current.depth + 1 });
      }
      continue;
    }
    const node = current.value as Record<string, unknown>;
    visit(node);
    for (const value of Object.values(node)) {
      if (value && typeof value === 'object') {
        stack.push({ value, depth: current.depth + 1 });
      }
    }
  }
}

function hasBottomCursor(payload: unknown): boolean {
  let found = false;
  walk(payload, (node) => {
    if (node.cursorType === 'Bottom' && stringValue(node.value)) found = true;
  });
  return found;
}

function socialKind(operation?: string): SocialListKind | undefined {
  if (operation === 'Followers') return 'followers';
  if (operation === 'Following') return 'following';
  if (operation === 'FollowersYouKnow') return 'followersYouKnow';
  return undefined;
}

function socialSubject(url: string, body?: unknown): string | undefined {
  const parsed = new URL(url);
  const rawVariables = parsed.searchParams.get('variables') ?? (typeof body === 'string' ? body : undefined);
  if (!rawVariables) return undefined;
  try {
    const variables = JSON.parse(rawVariables) as Record<string, unknown>;
    const nested = objectValue(variables.variables);
    return stringValue(variables.userId) ?? stringValue(nested?.userId);
  } catch {
    return undefined;
  }
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
