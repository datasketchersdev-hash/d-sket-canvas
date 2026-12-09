import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getSettings: vi.fn(), updateSettings: vi.fn(), changeLanguage: vi.fn() }));
vi.mock('@/lib/api/settings', () => ({ getSettings: mocks.getSettings, updateSettings: mocks.updateSettings }));
vi.mock('@/lib/i18n', () => ({ default: { changeLanguage: mocks.changeLanguage } }));
import { useSettingsStore } from '../settingsStore';

const server = (language: 'en' | 'ko' | 'ja') => ({
  theme: 'system', language, notifications: { email: true, push: true },
  aiPromptStrategy: 'summarize', speechLanguage: 'en',
});

describe('selected language survives server sync', () => {
  beforeEach(() => {
    useSettingsStore.getState().clearFeedback();
    useSettingsStore.getState().resetToDefaults();
    useSettingsStore.setState({ isLoaded: false });
    vi.clearAllMocks();
  });
  it.each(['en', 'ko', 'ja'] as const)('applies stored %s consistently without changing the selection', async language => {
    mocks.getSettings.mockResolvedValue(server(language));
    await useSettingsStore.getState().loadFromServer();
    expect(useSettingsStore.getState().settings.language).toBe(language);
    expect(mocks.changeLanguage).toHaveBeenLastCalledWith(language);
    const persisted = JSON.parse(localStorage.getItem('d-sket-settings')!);
    expect(persisted.state.settings.language).toBe(language);
  });
  it('does not overwrite a new user choice with a stale settings response', async () => {
    let resolve!: (value: ReturnType<typeof server>) => void;
    mocks.getSettings.mockReturnValue(new Promise(r => { resolve = r; }));
    const pending = useSettingsStore.getState().loadFromServer();
    useSettingsStore.getState().setLanguage('ja');
    resolve(server('ko'));
    await pending;
    expect(useSettingsStore.getState().settings.language).toBe('ja');
    expect(mocks.changeLanguage).toHaveBeenLastCalledWith('ja');
  });
});
