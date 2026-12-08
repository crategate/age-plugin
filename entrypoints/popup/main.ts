import { browser } from 'wxt/browser';
import { getSettings, saveSettings } from '../../src/settings';
import type { Diagnostics, Settings } from '../../src/types';
import '../../src/ui.css';

const enabled = document.querySelector<HTMLInputElement>('#enabled')!;
const minimumAge = document.querySelector<HTMLInputElement>('#minimum-age')!;
const ageUnit = document.querySelector<HTMLSelectElement>('#age-unit')!;
const saveStatus = document.querySelector<HTMLElement>('#save-status')!;
let settings: Settings;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

async function init(): Promise<void> {
  settings = await getSettings();
  enabled.checked = settings.enabled;
  minimumAge.value = String(settings.minimumAge);
  ageUnit.value = settings.ageUnit;
  await refreshDiagnostics();
}

async function refreshDiagnostics(): Promise<void> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const status = document.querySelector<HTMLElement>('#tab-status')!;
  if (!tab?.id) {
    status.textContent = 'Open x.com to see diagnostics.';
    return;
  }
  try {
    const diagnostics = await browser.tabs.sendMessage(tab.id, { type: 'age-filter:get-diagnostics' }) as Diagnostics;
    setText('#hidden', diagnostics.scanned === 0 ? '0' : String(diagnostics.hidden));
    setText('#classified', diagnostics.classified);
    setText('#unknown', diagnostics.unknown);
    setText('#cached', diagnostics.cachedUsers);
    status.textContent = diagnostics.scanned === 0 ? 'No supported X items found yet.' : '';
  } catch {
    status.textContent = 'Open or reload x.com to connect the filter.';
  }
}

function queueSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const value = Number(minimumAge.value);
    settings = {
      ...settings,
      enabled: enabled.checked,
      minimumAge: Number.isFinite(value) ? Math.max(0, Math.min(36500, Math.floor(value))) : 30,
      ageUnit: ageUnit.value as Settings['ageUnit'],
    };
    await saveSettings(settings);
    saveStatus.textContent = 'Saved';
    setTimeout(() => { saveStatus.textContent = ''; }, 1200);
  }, 200);
}

enabled.addEventListener('change', queueSave);
minimumAge.addEventListener('input', queueSave);
ageUnit.addEventListener('change', queueSave);
document.querySelector('#options')!.addEventListener('click', () => browser.runtime.openOptionsPage());
document.querySelector('#rescan')!.addEventListener('click', async () => {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    try {
      await browser.tabs.sendMessage(tab.id, { type: 'age-filter:rescan' });
      await new Promise((resolve) => setTimeout(resolve, 100));
    } catch {
    }
  }
  await refreshDiagnostics();
});

function setText(selector: string, value: unknown): void {
  document.querySelector(selector)!.textContent = String(value);
}

void init();
