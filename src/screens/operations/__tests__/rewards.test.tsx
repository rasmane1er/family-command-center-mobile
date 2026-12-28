import React from 'react';
import { Alert } from 'react-native';
import { render, act, fireEvent } from '@testing-library/react-native';
import { RewardsScreen } from '../RewardsScreen';
import { useFamilyStore } from '../../../store/useFamilyStore';
import { useAuthStore } from '../../../store/useAuthStore';

// The screen spent from the balance it already held, so redeeming after the
// child had earned more points on their own phone wiped those points.

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: any) => children ?? null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
// Stands in for the scrolling header, keeping the header and content it is given.
jest.mock('../../../components/common/CollapsibleHeader', () => ({
  CollapsibleHeader: ({ fullHeader, children }: any) => [fullHeader, children({})],
}));

const kid = (points: number) => ({ id: 'kid-1', familyId: 'family-1', name: 'Kiddo', role: 'child', points, level: 1 });
const item = { id: 'item-1', familyId: 'family-1', name: 'Ice Cream Trip', cost: 100 };

// What the server holds; the child has earned points since the app last looked.
let serverPoints = 105;
const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const writes = () => (global.fetch as jest.Mock).mock.calls.filter(([, init]) => init?.method === 'PATCH');

beforeEach(() => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => {
    if (url.includes('/sync/family')) return reply({ family: { id: 'family-1' }, members: [kid(serverPoints)] });
    if (url.includes('/rewards/catalog')) return reply({ items: [item] });
    return reply({ rewards: [], tasks: [], events: [] });
  });
  useFamilyStore.setState({
    family: { id: 'family-1' } as any,
    members: [kid(100) as any],
    rewardCatalog: [item as any],
  });
  useAuthStore.setState({ familyId: 'family-1' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

const redeem = async () => {
  const screen = await render(<RewardsScreen navigation={{ goBack: jest.fn() }} route={{ params: {} }} />);
  await act(async () => {});
  await fireEvent.press(screen.getByText('Ice Cream Trip'));
  const [, , buttons] = (Alert.alert as jest.Mock).mock.calls.at(-1);
  await act(async () => { await buttons[1].onPress(); });
};

it('spends from the balance the server has now', async () => {
  serverPoints = 105;
  await redeem();

  expect(writes()).toHaveLength(1);
  expect(JSON.parse(writes()[0][1].body)).toEqual({ points: 5 });
});

it('does not redeem if the points have since been spent', async () => {
  const screen = await render(<RewardsScreen navigation={{ goBack: jest.fn() }} route={{ params: {} }} />);
  serverPoints = 105;
  await act(async () => {});
  await fireEvent.press(screen.getByText('Ice Cream Trip'));
  const [, , buttons] = (Alert.alert as jest.Mock).mock.calls.at(-1);
  serverPoints = 20;
  await act(async () => { await buttons[1].onPress(); });

  expect(writes()).toEqual([]);
});
