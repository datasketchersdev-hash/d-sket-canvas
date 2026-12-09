import { createContext, useContext, useState, type PropsWithChildren } from 'react';

const SpeakerContext = createContext<{
  selected: string | null;
  toggle: (id: string) => void;
  recordingSpeaker: string;
  chooseRecordingSpeaker?: ((name: string) => void) | undefined;
} | null>(null);

export function MeetingSpeakerProvider({ children, recordingSpeaker, chooseRecordingSpeaker }: PropsWithChildren<{
  recordingSpeaker: string; chooseRecordingSpeaker?: ((name: string) => void) | undefined;
}>) {
  const [selected, setSelected] = useState<string | null>(null);
  return <SpeakerContext.Provider value={{
    selected, toggle: id => setSelected(current => current === id ? null : id), recordingSpeaker, chooseRecordingSpeaker,
  }}>{children}</SpeakerContext.Provider>;
}

export const useMeetingSpeaker = () => useContext(SpeakerContext);
