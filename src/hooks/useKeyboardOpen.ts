import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * True while the keyboard is up on Android, where the whole app moves above it
 * (see KeyboardSafeView) and the tab bar, with the room kept for it, steps aside.
 * Always false on iPhone, where each screen handles the keyboard itself.
 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(() => Platform.OS === 'android' && !!Keyboard.isVisible?.());

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return open;
}
