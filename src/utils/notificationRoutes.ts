/**
 * Where tapping a notification goes. Every tap (system notification, in-app
 * banner, notification list) is resolved here so they cannot drift apart.
 */

export type NotificationTarget =
  // A screen inside one of the bottom tabs.
  | { tab: 'Home' | 'Family' | 'Finance' | 'Operations'; screen?: string; params?: Record<string, string> }
  // A full screen on top of the tabs.
  | { stack: 'LiveChat' | 'Notifications' | 'MedicationManager' };

type Data = Record<string, unknown>;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined;

const FAMILY_SCREENS = [
  'Achievements', 'Allowance', 'ApprovalRequests', 'BirthdayTracker', 'Calendar', 'ChildDeviceDetail',
  'ChoreRotation', 'FamilyBoard', 'FamilyConnect', 'GiftPlanner', 'GuardianChat', 'HomeworkTracker', 'JoinRequests',
  'Rewards', 'SchoolCenter', 'SOSAlerts', 'Tasks',
];
const OPERATIONS_SCREENS = [
  'Automation', 'ChildcareManager', 'Documents', 'Emergency', 'HomeMaintenance', 'PetTracker', 'ShoppingList', 'Vehicles',
];
const FINANCE_SCREENS = ['Bills', 'InsuranceManager'];

/** For the routes named on in-app notifications (`action.route`). */
export function targetForRoute(route: string, params?: Record<string, string>): NotificationTarget | null {
  if (route === 'Home' || route === 'Family' || route === 'Finance' || route === 'Operations') return { tab: route };
  if (route === 'LiveChat' || route === 'Notifications' || route === 'MedicationManager') return { stack: route };
  const withParams = params && Object.keys(params).length > 0 ? { params } : {};
  if (FAMILY_SCREENS.includes(route)) return { tab: 'Family', screen: route, ...withParams };
  if (OPERATIONS_SCREENS.includes(route)) return { tab: 'Operations', screen: route, ...withParams };
  if (FINANCE_SCREENS.includes(route)) return { tab: 'Finance', screen: route, ...withParams };
  return null;
}

/** For the details sent with a notification. */
export function targetForData(data: Data | undefined): NotificationTarget | null {
  if (!data) return null;
  const deviceId = text(data.deviceId);
  const device = (): NotificationTarget =>
    deviceId
      ? { tab: 'Family', screen: 'ChildDeviceDetail', params: { deviceId } }
      : { tab: 'Family', screen: 'GuardianDashboard' };

  switch (data.type) {
    case 'message':
      return deviceId ? { tab: 'Family', screen: 'GuardianChat', params: { deviceId } } : null;
    case 'sos':
      return { tab: 'Family', screen: 'SOSAlerts' };
    case 'family_sos':
      return { tab: 'Operations', screen: 'Emergency' };
    case 'medication_reminder':
    case 'refill_reminder':
      return { stack: 'MedicationManager' };
    case 'vehicle_reminder':
      return { tab: 'Operations', screen: 'Vehicles' };
    case 'document_reminder':
      return { tab: 'Operations', screen: 'Documents' };
    case 'pet_reminder':
      return { tab: 'Operations', screen: 'PetTracker' };
    case 'maintenance_reminder':
      return { tab: 'Operations', screen: 'HomeMaintenance' };
    case 'insurance_reminder':
      return { tab: 'Finance', screen: 'InsuranceManager' };
    case 'join_approved':
      return { tab: 'Home' };
    case 'join_request':
      return { tab: 'Family', screen: 'JoinRequests' };
    case 'new_app':
      return { tab: 'Family', screen: 'ScreenTime' };
    case 'approval_request':
      return { tab: 'Family', screen: 'ApprovalRequests' };
    case 'geofence':
    // Sent by servers that had not renamed it to "geofence" yet.
    case 'entered':
    case 'exited':
    case 'low_battery':
    case 'tamper_alert':
    case 'web_filter_alert':
    case 'device_status_changed':
    case 'child_notification':
      return device();
    case 'chore_completed':
      return { tab: 'Family', screen: 'ChoreRotation' };
    case 'reward_redeemed':
      return { tab: 'Family', screen: 'Rewards' };
    case 'chore_assigned':
      return { tab: 'Family', screen: 'ChoreRotation' };
    case 'assignment_completed':
    case 'homework_assigned':
      return { tab: 'Family', screen: 'HomeworkTracker' };
    case 'task_assigned':
    case 'task_submitted':
    case 'task_reminder':
      return { tab: 'Family', screen: 'Tasks' };
    case 'event_added':
    case 'event_reminder':
      return { tab: 'Family', screen: 'Calendar' };
    case 'board_post':
      return { tab: 'Family', screen: 'FamilyBoard' };
    case 'connect_request':
    case 'connect_accepted':
      return { tab: 'Family', screen: 'FamilyConnect' };
    case 'bill_reminder':
      return { tab: 'Finance', screen: 'Bills' };
    case 'chat_reply':
      return { stack: 'LiveChat' };
    case 'morning_digest':
      return { tab: 'Home' };
    case 'local': {
      const route = text(data.route);
      const target = route ? targetForRoute(route, data.params as Record<string, string> | undefined) : null;
      return target ?? { stack: 'Notifications' };
    }
    default:
      return null;
  }
}

/** The `navigate` arguments for a target, from the screen that holds the tabs. */
export function navigateArgs(target: NotificationTarget): [string, object | undefined] {
  if ('stack' in target) return [target.stack, undefined];
  return [
    'Tabs',
    {
      screen: target.tab,
      params: target.screen ? { screen: target.screen, params: target.params, initial: false } : undefined,
    },
  ];
}
