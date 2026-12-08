import { browser } from 'wxt/browser';
import { getSettings, normalizeHandle, saveSettings } from '../../src/settings';
import type { Settings } from '../../src/types';
import '../../src/ui.css';

const form = document.querySelector<HTMLFormElement>('#settings-form')!;
const status = document.querySelector<HTMLElement>('#save-status')!;

async function init(): Promise<void> {
  const settings = await getSettings();
  input('#enabled').checked = settings.enabled;
  input('#minimum-age').value = String(settings.minimumAge);
  select('#age-unit').value = settings.ageUnit;
  select('#unknown-age').value = settings.unknownAge;
  input('#show-placeholders').checked = settings.showPlaceholders;
  input('#mutual-followers').value = String(settings.minimumMutualFollowers);
  input('#mutual-following').value = String(settings.minimumMutualFollowing);
  document.querySelector<HTMLTextAreaElement>('#allowlist')!.value = settings.allowlist.join(', ');
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const allowlistText = document.querySelector<HTMLTextAreaElement>('#allowlist')!.value;
  const settings: Settings = {
    enabled: input('#enabled').checked,
    minimumAge: numberValue('#minimum-age'),
    ageUnit: select('#age-unit').value as Settings['ageUnit'],
    unknownAge: select('#unknown-age').value as Settings['unknownAge'],
    showPlaceholders: input('#show-placeholders').checked,
    minimumMutualFollowers: numberValue('#mutual-followers'),
    minimumMutualFollowing: numberValue('#mutual-following'),
    allowlist: [...new Set(allowlistText.split(/[\s,]+/).map(normalizeHandle).filter(Boolean))],
  };
  await saveSettings(settings);
  status.textContent = 'Saved';
  setTimeout(() => { status.textContent = ''; }, 1500);
});

document.querySelector('#clear-cache')!.addEventListener('click', async () => {
  await browser.storage.local.remove('metadataCache');
  status.textContent = 'Profile cache cleared';
});

function input(selector: string): HTMLInputElement {
  return document.querySelector<HTMLInputElement>(selector)!;
}

function select(selector: string): HTMLSelectElement {
  return document.querySelector<HTMLSelectElement>(selector)!;
}

function numberValue(selector: string): number {
  const value = Number(input(selector).value);
  return Number.isFinite(value) ? Math.max(0, Math.min(1000000, Math.floor(value))) : 0;
}

void init();
