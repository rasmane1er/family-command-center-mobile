import React from 'react';
import { render, act, fireEvent } from '@testing-library/react-native';
import { format, startOfWeek } from 'date-fns';
import { MealPlanningScreen } from '../MealPlanningScreen';
import { useOperationsStore } from '../../../store/useOperationsStore';
import { useAuthStore } from '../../../store/useAuthStore';

// Both of these lost saved meal plans: opening the screen wrote an empty week
// over the stored one, and a failed refresh replaced the plans with nothing.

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
jest.mock('../../../hooks/useTabBarInset', () => ({ useTabBarInset: () => 0 }));

const week = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd');
const savedPlan = {
  id: 'plan-1',
  familyId: 'family-1',
  weekStart: week,
  meals: { monday: { dinner: { name: 'Lasagne', calories: 600, prepTime: 40, tags: [] } } },
};

const dinnerNames = () =>
  useOperationsStore.getState().mealPlans.map((p) => (p.meals as any).monday?.dinner?.name);

beforeEach(() => {
  // Only the meal plan read is refused, as the server was doing; the rest of the refresh works.
  global.fetch = jest.fn().mockImplementation(async (url: string) =>
    url.includes('/meal-plans/')
      ? { ok: false, status: 403, json: async () => ({ error: 'Forbidden' }) }
      : { ok: true, status: 200, json: async () => ({ assets: [], items: [], vehicles: [], documents: [] }) });
  useOperationsStore.setState({ mealPlans: [savedPlan as any] });
  useAuthStore.setState({ familyId: 'family-1' });
});

it('saves a week the user generates', async () => {
  useOperationsStore.setState({ mealPlans: [] });
  const screen = await render(<MealPlanningScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />);
  await act(async () => {});
  await fireEvent.press(screen.getByLabelText('Generate a week of meals'));
  await act(async () => {});

  const writes = (global.fetch as jest.Mock).mock.calls.filter(([, init]) => init?.method === 'PUT');
  expect(writes).toHaveLength(1);
  expect(JSON.parse(writes[0][1].body).meals.monday.dinner.name).toBe('Chicken Stir Fry');
});

it('keeps the saved week when the screen is opened', async () => {
  await render(<MealPlanningScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() }} />);
  await act(async () => {});

  expect(dinnerNames()).toEqual(['Lasagne']);
  const writes = (global.fetch as jest.Mock).mock.calls.filter(([, init]) => init?.method === 'PUT');
  expect(writes).toEqual([]);
});

it('keeps the saved plans when the server cannot be read', async () => {
  await act(async () => {
    await useOperationsStore.getState().fetchFromServer('family-1');
  });

  expect(dinnerNames()).toEqual(['Lasagne']);
});

it('keeps the saved plans when a refresh has no family yet', async () => {
  await act(async () => {
    await useOperationsStore.getState().fetchFromServer();
  });

  expect(dinnerNames()).toEqual(['Lasagne']);
});
