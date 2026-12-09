interface EditorFeatureFlagEnv {
  DEV?: boolean;
}

export function shouldShowEditorAiAssistant({
  isGuestMode,
  env = import.meta.env,
}: {
  isGuestMode: boolean;
  env?: EditorFeatureFlagEnv;
}): boolean {
  return !isGuestMode && env.DEV === true;
}
