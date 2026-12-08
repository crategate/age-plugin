# X Account Age Filter

Local Manifest V3 browser extension for Chrome and Brave. It hides X posts, reposts, replies, notifications, account cards, and profile headers when an account is younger than a configured threshold. Firefox is available as a secondary build.

## Features

- Age threshold in days, months, or years.
- Permanent handle allowlist.
- Optional mutual-follower and mutual-following exemptions. Either threshold can exempt an account.
- Compact placeholders with a per-item **Show anyway** action.
- Unknown-age fail-open behavior by default; hiding unknown ages is optional.
- Local settings and profile cache only. No backend, analytics, remote code, or AI requests.
- Popup diagnostics for hidden, classified, unknown, and cached accounts.

## Important limitations

X tweet DOM does not reliably include account creation dates. This extension learns profile metadata from GraphQL responses that X already loads. It makes no additional X API requests and does not automate pagination.

Coverage is therefore best-effort. A profile stays unknown until X loads its metadata. Most timeline and profile responses should include it, but X can change response schemas without notice.

Mutual counts use these definitions:

- **Mutual followers:** people you follow who also follow the account.
- **Mutual following:** your followers whom the account follows.

To enable the mutual-follower exception for an account:

1. Open the account's X profile while logged in and keep the extension enabled.
2. Select the **Followed by …** / **Followers you know** link. X shows this link only when applicable.
3. Load enough listed accounts to reach your configured threshold. Scroll the list if necessary.
4. Return to the timeline or thread. The extension re-evaluates the account automatically.

For mutual following, open your own followers list and the account's following list. Load enough entries to establish the configured number of intersections.

Partial lists can prove that an account meets an exception threshold. They cannot prove that the account falls below it. Captured social data is stored locally and shared across reloads and windows in the same browser profile. Switching X accounts clears viewer-specific social data from the cache.

## X terms and account risk

X does not publish or support its web client's internal GraphQL interface for third-party extensions. X's Terms expressly restrict unauthorized scraping and access through unpublished interfaces. Passive response inspection is lower risk than automated lookups, but does not guarantee compliance. Review [X's Terms](https://x.com/en/tos) before using or distributing this extension. Internal schema changes or enforcement can break the extension.

The official X API is the supported alternative for a product that requires reliable or complete metadata. It adds credentials, pay-per-use charges, and API rate limits.

## Install locally

Requirements: Node.js 24 or a compatible current Node.js release.

```sh
npm install
npm run build
```

Chrome:

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked**.
4. Select `.output/chrome-mv3`.

Brave:

1. Open `brave://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked**.
4. Select `.output/chrome-mv3`.

Open `x.com`, then use the extension toolbar button to change the age threshold or open all settings. Reload an already-open X tab after installation.

## Firefox build

```sh
npm run build:firefox
```

Output: `.output/firefox-mv3`. Use Firefox's temporary-extension loading for local testing. Signed distribution requires an add-on ID, which is already present in the manifest.

## Development

```sh
npm run dev
npm run check
npm run build
npm run build:firefox
```

Key files:

- `entrypoints/x-bridge.content.ts`: MAIN-world response bridge. It discards full responses and never captures authorization headers or cookies.
- `entrypoints/content.ts`: isolated-world validation, DOM matching, filtering, and diagnostics.
- `src/cache.ts`: local profile and social-list cache.
- `src/decision.ts`: age and exception decision logic.
- `entrypoints/popup`: quick controls and current-tab counts.
- `entrypoints/options`: full settings, allowlist, cache controls, and risk notice.

## Privacy

Settings use browser sync storage. Profile and social metadata use local browser storage. The extension does not transmit browsing data to any server operated by this project. Normal X page requests still go to X. No cookies, CSRF tokens, authorization headers, or full GraphQL responses are persisted.

Use **Clear profile cache** in settings to remove locally cached profile and social data.
