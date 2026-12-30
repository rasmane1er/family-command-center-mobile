import React from 'react';
import { KeyboardAvoidingView as NativeKeyboardAvoidingView, Platform, type KeyboardAvoidingViewProps } from 'react-native';

import { useKeyboardOpen } from '../../hooks/useKeyboardOpen';

/**
 * React Native's KeyboardAvoidingView, except that on Android it only pads while
 * the keyboard is open. Drawing edge to edge, Android can otherwise leave a
 * blank strip the height of the phone's buttons after the keyboard closes.
 */
export function KeyboardAvoidingView({ enabled = true, ...props }: KeyboardAvoidingViewProps) {
  const keyboardOpen = useKeyboardOpen();
  return (
    <NativeKeyboardAvoidingView {...props} enabled={enabled && (Platform.OS !== 'android' || keyboardOpen)} />
  );
}
