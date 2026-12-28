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
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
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

const open = async (params = {}) => {
  const screen = await render(<RewardsScreen navigation={{ goBack: jest.fn() }} route={{ params }} />);
  await act(async () => {});
  return screen;
};
const sentTo = (path: string, method: string) =>
  (global.fetch as jest.Mock).mock.calls.filter(([url, init]) => url.endsWith(path) && init?.method === method);

it('lets a parent edit a reward', async () => {
  const screen = await open();
  await fireEvent.press(screen.getByLabelText('rewards.editReward: Ice Cream Trip'));
  await fireEvent.changeText(screen.getByLabelText('rewards.costLabel'), '80');
  await fireEvent.press(screen.getByText('rewards.saveChanges'));
  await act(async () => {});

  const [edit] = sentTo('/rewards/catalog/item-1', 'PATCH');
  expect(JSON.parse(edit[1].body)).toEqual({ name: 'Ice Cream Trip', description: '', cost: 80 });
  expect(useFamilyStore.getState().rewardCatalog[0].cost).toBe(80);
});

it.each([
  ['rewards.addPoints', 135],
  ['rewards.takePoints', 75],
])('lets a parent correct the points with %s', async (button, expected) => {
  const screen = await open();
  await fireEvent.press(screen.getByLabelText('rewards.adjustPoints'));
  await fireEvent.changeText(screen.getByLabelText('rewards.adjustAmount'), '30');
  serverPoints = 105;
  await act(async () => { await fireEvent.press(screen.getByText(button)); });
  await act(async () => {});

  expect(JSON.parse(writes()[0][1].body)).toEqual({ points: expected });
});

it('shows a child none of the parent controls, however they arrive', async () => {
  useFamilyStore.setState({ activeMemberId: 'kid-1' });
  const screen = await open();

  for (const label of ['rewards.addReward', 'rewards.adjustPoints', 'rewards.editReward: Ice Cream Trip']) {
    expect(screen.queryByLabelText(label)).toBeNull();
  }
});

it('offers only the badges that can be earned', async () => {
  const screen = await open();
  await fireEvent.press(screen.getByText('rewards.tabAchievements'));

  expect(screen.getByText('rewards.badgeTaskStar')).toBeTruthy();
  expect(screen.getByText('rewards.badgeSaver')).toBeTruthy();
  expect(screen.queryByText('Team Player')).toBeNull();
});

it('does not add the starter rewards just by reloading the family', async () => {
  useFamilyStore.setState({ rewardCatalog: [], hasSeededRewardCatalog: false });
  await act(async () => { await useFamilyStore.getState().fetchFromServer(); });

  expect(sentTo('/rewards/catalog', 'POST')).toEqual([]);
});
