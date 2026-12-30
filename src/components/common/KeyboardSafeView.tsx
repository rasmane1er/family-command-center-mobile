import React from 'react';
import { Platform } from 'react-native';

import { KeyboardAvoidingView } from './KeyboardAvoidingView';

/**
 * Android 15 and later draw apps edge to edge, so the window no longer shrinks
 * when the keyboard opens and it covers whatever is at the bottom. This moves
 * the whole app above the keyboard. Where the window does still shrink, there is
 * no overlap left and it adds nothing. Pop-up windows are outside it, so a form
 * in a Modal needs its own KeyboardAvoidingView.
 */
export function KeyboardSafeView({ children }: { children: React.ReactNode }) {
  if (Platform.OS !== 'android') return <>{children}</>;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      {children}
    </KeyboardAvoidingView>
  );
}
