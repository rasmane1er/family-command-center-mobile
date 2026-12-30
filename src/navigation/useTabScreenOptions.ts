import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardOpen } from '../hooks/useKeyboardOpen';
import { useTheme } from '../theme/ThemeContext';
import { HIDDEN_SCREENS } from './CustomTabBar';

/**
 * Options for the screen stacks inside the tabs.
 *
 * The tab bar floats over the screens and sits above the phone's own buttons.
 * Each screen reserves room for the bar itself; this reserves the room for the
 * buttons underneath it, so the last items in a list can scroll clear of both.
 * Screens that hide the tab bar lay out their own bottom edge.
 */
export function useTabScreenOptions() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const keyboardOpen = useKeyboardOpen();
  return ({ route }: { route: { name: string } }) => ({
    headerShown: false,
    contentStyle: HIDDEN_SCREENS.has(route.name)
      ? undefined
      : { paddingBottom: keyboardOpen ? 0 : insets.bottom || 12, backgroundColor: colors.background },
  });
}
