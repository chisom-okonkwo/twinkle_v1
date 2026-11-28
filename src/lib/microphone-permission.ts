export function microphonePermissionIssue(permission: { granted: boolean; canAskAgain?: boolean }, expoGo = false) {
  if (permission.granted) return null;
  if (permission.canAskAgain !== false) return {
    needsSettings: false,
    message: 'Microphone permission was not granted. Tap Start recording again and allow microphone access when prompted.',
  };
  return {
    needsSettings: true,
    message: expoGo
      ? 'Microphone access is blocked for Expo Go. Open its app settings → Permissions → Microphone and allow access, then return and tap Start recording.'
      : 'Microphone access is blocked. Open Twinkle’s app settings → Permissions → Microphone and allow access. If Microphone is not listed, install the updated Twinkle app.',
  };
}
