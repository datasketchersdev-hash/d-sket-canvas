/**
 * Settings Store
 * Zustand store for managing user settings with localStorage persistence
 */

import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import i18n from '@/lib/i18n';
import { getSettings, updateSettings } from '@/lib/api/settings';
import type { ServerSettings, UpdateSettingsRequest } from '@/lib/api/settings';
import type { UILanguage, Theme } from '@/types';

export type { Theme };

/**
 * Language type — alias for UILanguage, single source in types/index.ts (#736)
 */
export type Language = UILanguage;

/**
 * AI prompt strategy type
 * 'summarize': summarize prompt before sending to AI (default)
 * 'raw': send prompt as-is
 */
export type AIPromptStrategy = 'summarize' | 'raw';

/**
 * Speech recognition language for meetings
 */
export type SpeechLanguage = 'ko' | 'en' | 'ja';

/**
 * User settings state
 */
export interface UserSettings {
  theme: Theme;
  notifications: boolean;
  language: Language;
  aiPromptStrategy: AIPromptStrategy;
  speechLanguage: SpeechLanguage;
}

/**
 * Settings store state
 */
interface SettingsState {
  // Settings values
  settings: UserSettings;

  // UI state
  isSaving: boolean;
  saveError: string | null;
  saveSuccess: boolean;
  isLoaded: boolean;
}

/**
 * Settings store actions
 */
interface SettingsActions {
  // Setters for individual settings
  setTheme: (theme: Theme) => void;
  setNotifications: (enabled: boolean) => void;
  setLanguage: (language: Language) => void;
  setAIPromptStrategy: (strategy: AIPromptStrategy) => void;
  setSpeechLanguage: (language: SpeechLanguage) => void;

  // Bulk update
  updateSettings: (settings: Partial<UserSettings>) => void;

  // Save action (with feedback)
  saveSettings: () => Promise<void>;

  // Silent auto-save (no isSaving/saveError updates — used for debounced sync)
  autoSaveSettings: () => Promise<void>;

  // Load settings from server (called on login)
  loadFromServer: () => Promise<void>;

  // Clear feedback
  clearFeedback: () => void;

  // Reset to defaults
  resetToDefaults: () => void;
}

/**
 * Default settings
 */
const defaultSettings: UserSettings = {
  theme: 'system',
  notifications: true,
  language: 'en',
  aiPromptStrategy: 'summarize',
  speechLanguage: 'ko',
};

/**
 * Initial state
 */
const initialState: SettingsState = {
  settings: defaultSettings,
  isSaving: false,
  saveError: null,
  saveSuccess: false,
  isLoaded: false,
};

/**
 * Apply theme to document.
 *
 * @param theme - Target theme value
 * @param animate - Whether to play the theme-transition animation (default: true).
 *                  Pass false during initial page load to avoid flash.
 */
function applyTheme(theme: Theme, animate = true): void {
  const root = document.documentElement;

  // Add transitioning class before the theme change so CSS picks it up
  // on the very first repaint that reflects the new variable values.
  // Only animate when explicitly requested AND the user hasn't opted out.
  const shouldAnimate =
    animate &&
    typeof window !== 'undefined' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (shouldAnimate) {
    root.classList.add('theme-transitioning');
  }

  if (theme === 'system') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.classList.toggle('dark', prefersDark);
    root.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  } else {
    root.classList.toggle('dark', theme === 'dark');
    root.setAttribute('data-theme', theme);
  }

  if (shouldAnimate) {
    // Remove the class slightly after the transition duration (300ms) so the
    // browser finishes rendering before we stop constraining transitions.
    setTimeout(() => {
      root.classList.remove('theme-transitioning');
    }, 320);
  }
}

/**
 * Setup system theme change listener
 * Re-applies theme when OS preference changes and user has selected 'system'
 */
// #745: Return cleanup function and store it for potential teardown
function setupSystemThemeListener(): () => void {
  if (typeof window === 'undefined') return () => {};

  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

  const handleChange = () => {
    const state = useSettingsStore.getState();
    if (state.settings.theme === 'system') {
      applyTheme('system');
    }
  };

  mediaQuery.addEventListener('change', handleChange);

  return () => mediaQuery.removeEventListener('change', handleChange);
}

// OS 테마 변경 리스너 — 앱 lifetime 동안 유지되므로 cleanup ref를 보관하지 않는다.
if (typeof window !== 'undefined') {
  setupSystemThemeListener();
}

// Track save success timeout for cleanup
let saveSuccessTimeoutId: ReturnType<typeof setTimeout> | null = null;

// Debounced auto-save timeout — fires 1.5s after last setting change
let autoSaveTimeoutId: ReturnType<typeof setTimeout> | null = null;

/**
 * Schedule a silent server sync 1.5s after the last setting change.
 * Does not update isSaving / saveError so as not to interrupt the user.
 * Offline failures are silently swallowed — localStorage already holds the value.
 */
function scheduleAutoSave(saveFn: () => Promise<void>): void {
  if (autoSaveTimeoutId) {
    clearTimeout(autoSaveTimeoutId);
  }
  autoSaveTimeoutId = setTimeout(() => {
    autoSaveTimeoutId = null;
    saveFn().catch(() => {
      // Silent — user can click "Save" manually if needed
    });
  }, 1500);
}

/**
 * Settings store with localStorage persistence
 */
export const useSettingsStore = create<SettingsState & SettingsActions>()(
  devtools(
    persist(
      (set, get) => ({
        ...initialState,

        /**
         * Set theme
         */
        setTheme: (theme: Theme) => {
          set(
            (state) => ({
              settings: { ...state.settings, theme },
            }),
            false,
            'setTheme'
          );
          applyTheme(theme);
          if (get().isLoaded) scheduleAutoSave(get().autoSaveSettings);
        },

        /**
         * Set notifications
         */
        setNotifications: (notifications: boolean) => {
          set(
            (state) => ({
              settings: { ...state.settings, notifications },
            }),
            false,
            'setNotifications'
          );
          if (get().isLoaded) scheduleAutoSave(get().autoSaveSettings);
        },

        /**
         * Set language
         */
        setLanguage: (language: Language) => {
          void i18n.changeLanguage(language);
          set(
            (state) => ({
              settings: { ...state.settings, language },
            }),
            false,
            'setLanguage'
          );
          if (get().isLoaded) scheduleAutoSave(get().autoSaveSettings);
        },

        /**
         * Set AI prompt strategy
         */
        setAIPromptStrategy: (aiPromptStrategy: AIPromptStrategy) => {
          set(
            (state) => ({
              settings: { ...state.settings, aiPromptStrategy },
            }),
            false,
            'setAIPromptStrategy'
          );
          if (get().isLoaded) scheduleAutoSave(get().autoSaveSettings);
        },

        /**
         * Set speech recognition language
         */
        setSpeechLanguage: (speechLanguage: SpeechLanguage) => {
          set(
            (state) => ({
              settings: { ...state.settings, speechLanguage },
            }),
            false,
            'setSpeechLanguage'
          );
          if (get().isLoaded) scheduleAutoSave(get().autoSaveSettings);
        },

        /**
         * Update multiple settings at once
         */
        updateSettings: (newSettings: Partial<UserSettings>) => {
          set(
            (state) => ({
              settings: { ...state.settings, ...newSettings },
            }),
            false,
            'updateSettings'
          );

          // Apply theme if it was updated
          if (newSettings.theme) {
            applyTheme(newSettings.theme);
          }
          if (get().isLoaded) scheduleAutoSave(get().autoSaveSettings);
        },

        /**
         * Save settings to server with localStorage fallback
         */
        saveSettings: async () => {
          set({ isSaving: true, saveError: null, saveSuccess: false }, false, 'saveSettings/pending');

          if (saveSuccessTimeoutId) {
            clearTimeout(saveSuccessTimeoutId);
            saveSuccessTimeoutId = null;
          }

          try {
            const { settings } = get();
            const payload: UpdateSettingsRequest = {
              theme: settings.theme,
              language: settings.language,
              notifications: { email: settings.notifications, push: settings.notifications },
              aiPromptStrategy: settings.aiPromptStrategy,
              speechLanguage: settings.speechLanguage,
            };
            await updateSettings(payload);

            set({ isSaving: false, saveSuccess: true }, false, 'saveSettings/fulfilled');

            saveSuccessTimeoutId = setTimeout(() => {
              const state = get();
              if (state.saveSuccess) {
                set({ saveSuccess: false }, false, 'saveSettings/clearSuccess');
              }
              saveSuccessTimeoutId = null;
            }, 3000);
          } catch (error) {
            // Offline fallback: settings already in localStorage via persist middleware
            const message = error instanceof Error ? error.message : 'Failed to save settings';
            set({ isSaving: false, saveError: message }, false, 'saveSettings/rejected');
          }
        },

        /**
         * Silent auto-save: syncs current settings to server without UI feedback.
         * Used by the debounced auto-save triggered after each setting change.
         */
        autoSaveSettings: async () => {
          const { settings } = get();
          const payload: UpdateSettingsRequest = {
            theme: settings.theme,
            language: settings.language,
            notifications: { email: settings.notifications, push: settings.notifications },
            aiPromptStrategy: settings.aiPromptStrategy,
            speechLanguage: settings.speechLanguage,
          };
          await updateSettings(payload);
        },

        /**
         * Load settings from server (called on login/app init)
         * Server settings override localStorage; offline keeps localStorage values
         */
        loadFromServer: async () => {
          const languageBeforeRequest = get().settings.language;
          try {
            const server: ServerSettings = await getSettings();
            const merged: UserSettings = {
              theme: server.theme as Theme,
              notifications: server.notifications?.push ?? server.notifications?.email ?? true,
              // A user selection made while loading must win over a stale response.
              language: get().settings.language !== languageBeforeRequest
                ? get().settings.language
                : (server.language || 'en') as Language,
              aiPromptStrategy: server.aiPromptStrategy as AIPromptStrategy,
              speechLanguage: (server.speechLanguage as SpeechLanguage) || 'ko',
            };
            set({ settings: merged, isLoaded: true }, false, 'loadFromServer/fulfilled');
            applyTheme(merged.theme);
            void i18n.changeLanguage(merged.language);
          } catch {
            // Offline: keep localStorage settings; ensure isLoaded is still set
            set((state) => ({ isLoaded: state.isLoaded || true }), false, 'loadFromServer/offline');
          }
        },

        /**
         * Clear feedback messages
         */
        clearFeedback: () => {
          // Clear any pending timeouts
          if (saveSuccessTimeoutId) {
            clearTimeout(saveSuccessTimeoutId);
            saveSuccessTimeoutId = null;
          }
          if (autoSaveTimeoutId) {
            clearTimeout(autoSaveTimeoutId);
            autoSaveTimeoutId = null;
          }
          set({ saveError: null, saveSuccess: false }, false, 'clearFeedback');
        },

        /**
         * Reset settings to defaults
         */
        resetToDefaults: () => {
          // Clear any pending timeouts
          if (saveSuccessTimeoutId) {
            clearTimeout(saveSuccessTimeoutId);
            saveSuccessTimeoutId = null;
          }
          if (autoSaveTimeoutId) {
            clearTimeout(autoSaveTimeoutId);
            autoSaveTimeoutId = null;
          }
          set(
            { settings: defaultSettings, isSaving: false, saveError: null, saveSuccess: false },
            false,
            'resetToDefaults'
          );
          applyTheme(defaultSettings.theme);
        },
      }),
      {
        name: 'd-sket-settings',
        partialize: (state) => ({ settings: state.settings }),
        onRehydrateStorage: () => (state) => {
          if (state) {
            // Mark as loaded and apply theme after rehydration.
            // No animation on initial load — prevents a color flash on mount.
            state.isLoaded = true;
            applyTheme(state.settings.theme, false);
          }
        },
      }
    ),
    { name: 'settings-store' }
  )
);

/**
 * Selector hooks for optimized re-renders
 */
export const useSettings = () => useSettingsStore((state) => state.settings);
export const useTheme = () => useSettingsStore((state) => state.settings.theme);
export const useNotifications = () => useSettingsStore((state) => state.settings.notifications);
export const useLanguage = () => useSettingsStore((state) => state.settings.language);
export const useAIPromptStrategy = () => useSettingsStore((state) => state.settings.aiPromptStrategy);
export const useSpeechLanguage = () => useSettingsStore((state) => state.settings.speechLanguage);
export const useIsSavingSettings = () => useSettingsStore((state) => state.isSaving);
export const useSaveError = () => useSettingsStore((state) => state.saveError);
export const useSaveSuccess = () => useSettingsStore((state) => state.saveSuccess);
export const useIsSettingsLoaded = () => useSettingsStore((state) => state.isLoaded);

export default useSettingsStore;
