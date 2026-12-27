import * as fs from 'fs';
import * as path from 'path';
import { navigateArgs, targetForData, targetForRoute } from '../notificationRoutes';

const SRC = path.join(__dirname, '..', '..');
const read = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');
const screensIn = (file: string) => [...read(file).matchAll(/name="(\w+)"/g)].map((m) => m[1]);

const NAVIGATORS: Record<string, string[]> = {
  Family: screensIn('navigation/FamilyNavigator.tsx'),
  Finance: screensIn('navigation/FinanceNavigator.tsx'),
  Operations: screensIn('navigation/OperationsNavigator.tsx'),
};
const FULL_SCREENS = screensIn('navigation/MainNavigator.tsx');

function expectRealScreen(target: ReturnType<typeof targetForData>) {
  expect(target).not.toBeNull();
  if (!target) return;
  if ('stack' in target) expect(FULL_SCREENS).toContain(target.stack);
  else if (target.screen) expect(NAVIGATORS[target.tab]).toContain(target.screen);
}

const PUSH_TYPES = [
  'message', 'sos', 'family_sos', 'approval_request', 'geofence', 'low_battery', 'tamper_alert',
  'device_status_changed', 'child_notification', 'chore_completed', 'assignment_completed', 'homework_assigned', 'chore_assigned', 'reward_redeemed',
  'task_assigned', 'task_submitted', 'task_reminder', 'event_added', 'event_reminder', 'board_post',
  'connect_request', 'connect_accepted', 'bill_reminder', 'chat_reply', 'morning_digest',
  'medication_reminder', 'refill_reminder', 'vehicle_reminder', 'document_reminder', 'insurance_reminder',
  'pet_reminder', 'maintenance_reminder', 'join_request',
];

describe('notification taps', () => {
  it.each(PUSH_TYPES)('"%s" opens a screen that exists', (type) => {
    expectRealScreen(targetForData({ type, deviceId: 'd1' }));
  });

  it('opens the right child device or chat', () => {
    expect(targetForData({ type: 'geofence', deviceId: 'd1' })).toEqual({
      tab: 'Family', screen: 'ChildDeviceDetail', params: { deviceId: 'd1' },
    });
    expect(targetForData({ type: 'message', deviceId: 'd2' })).toEqual({
      tab: 'Family', screen: 'GuardianChat', params: { deviceId: 'd2' },
    });
  });

  it('every in-app notification action opens a screen that exists', () => {
    const sources = ['hooks/useNotificationTriggers.ts', 'hooks/useAutomationEngine.ts', 'screens/operations/RewardsScreen.tsx'];
    const routes = sources.flatMap((file) => [...read(file).matchAll(/route: '(\w+)'/g)].map((m) => m[1]));
    expect(routes.length).toBeGreaterThan(10);
    for (const route of routes) expectRealScreen(targetForRoute(route));
  });

  it('sends a tapped on-device notification to its action, or the list', () => {
    expect(targetForData({ type: 'local', route: 'Bills' })).toEqual({ tab: 'Finance', screen: 'Bills' });
    expect(targetForData({ type: 'local' })).toEqual({ stack: 'Notifications' });
  });

  it('builds the nested navigate call', () => {
    expect(navigateArgs({ tab: 'Family', screen: 'Tasks' })).toEqual([
      'Tabs', { screen: 'Family', params: { screen: 'Tasks', params: undefined, initial: false } },
    ]);
  });
});
