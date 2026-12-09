/**
 * AI Config Slice
 * BYOK provider/model defaults (localStorage-backed)
 */

import type { StateCreator } from 'zustand';
import type { AIStore, AIConfigState, AIConfigActions } from './types';

const LS_KEY_DEFAULT_PROVIDER = 'byok-default-provider';
const LS_KEY_DEFAULT_MODEL = 'byok-default-model';

function readLocalStorageValue(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export const configInitialState: AIConfigState = {
  defaultByokProvider: readLocalStorageValue(LS_KEY_DEFAULT_PROVIDER),
  defaultByokModel: readLocalStorageValue(LS_KEY_DEFAULT_MODEL),
};

export const createConfigSlice: StateCreator<
  AIStore,
  [['zustand/devtools', never]],
  [],
  AIConfigState & AIConfigActions
> = (set) => ({
  ...configInitialState,

  setDefaultByok: (provider, model) => {
    try {
      if (provider) {
        localStorage.setItem(LS_KEY_DEFAULT_PROVIDER, provider);
      } else {
        localStorage.removeItem(LS_KEY_DEFAULT_PROVIDER);
      }
      if (model) {
        localStorage.setItem(LS_KEY_DEFAULT_MODEL, model);
      } else {
        localStorage.removeItem(LS_KEY_DEFAULT_MODEL);
      }
    } catch {
      // localStorage 접근 불가 시 무시
    }
    set({ defaultByokProvider: provider, defaultByokModel: model });
  },
});
