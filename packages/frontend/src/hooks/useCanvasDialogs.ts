import { useState } from 'react';

export interface DialogState {
  ai: boolean;
  history: boolean;
  share: boolean;
  comment: boolean;
  export: boolean;
  import: boolean;
  settings: boolean;
  meeting: boolean;
  meetingHistory: boolean;
  outline: boolean;
}

const initialDialogs: DialogState = {
  ai: false,
  history: false,
  share: false,
  comment: false,
  export: false,
  import: false,
  settings: false,
  meeting: false,
  meetingHistory: false,
  outline: false,
};

export function useCanvasDialogs() {
  const [dialogs, setDialogs] = useState<DialogState>(initialDialogs);

  const open = (name: keyof DialogState) =>
    setDialogs((prev) => ({ ...prev, [name]: true }));

  const close = (name: keyof DialogState) =>
    setDialogs((prev) => ({ ...prev, [name]: false }));

  const toggle = (name: keyof DialogState) =>
    setDialogs((prev) => ({ ...prev, [name]: !prev[name] }));

  return { dialogs, open, close, toggle };
}
