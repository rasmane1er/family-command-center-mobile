import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useFamilyStore } from '../store/useFamilyStore';
import { useFinanceStore } from '../store/useFinanceStore';
import { useHomeMaintenanceStore } from '../store/useHomeMaintenanceStore';
import { useInsuranceStore } from '../store/useInsuranceStore';
import { useMedicationStore } from '../store/useMedicationStore';
import { useOperationsStore } from '../store/useOperationsStore';
import { usePetStore } from '../store/usePetStore';
import { buildReminders, REMINDER_PREFIX, type Reminder } from '../utils/reminders';

const REFRESH_EVERY_MS = 10 * 60_000;
let refreshedAt = 0;
let refreshedFor = '';

// These records are otherwise only fetched when their own screen is opened, so
// a date the other parent added would never be reminded about on this phone.
function refreshRecords(familyId: string): void {
  if (familyId === refreshedFor && Date.now() - refreshedAt < REFRESH_EVERY_MS) return;
  refreshedFor = familyId;
  refreshedAt = Date.now();
  // Each store keeps what it has when its request fails.
  void useOperationsStore.getState().fetchFromServer(familyId);
  void useInsuranceStore.getState().fetchFromServer();
  void usePetStore.getState().fetchFromServer();
  void useHomeMaintenanceStore.getState().fetchFromServer();
}

function triggerFor(reminder: Reminder): Notifications.NotificationTriggerInput {
  const channel = Platform.OS === 'android' ? { channelId: 'default' } : {};
  const hour = reminder.at.getHours();
  const minute = reminder.at.getMinutes();
  if (reminder.repeat?.every === 'day') {
    return { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, ...channel };
  }
  if (reminder.repeat?.every === 'week') {
    // Expo counts weekdays from 1 (Sunday).
    return { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: reminder.at.getDay() + 1, hour, minute, ...channel };
  }
  return { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.at, ...channel };
}

async function sync(reminders: Reminder[]): Promise<void> {
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return;

  const waiting = (await Notifications.getAllScheduledNotificationsAsync())
    .map((n) => n.identifier)
    .filter((id) => id.startsWith(REMINDER_PREFIX));
  const wanted = new Set(reminders.map((r) => r.id));
  const have = new Set(waiting);

  for (const id of waiting) {
    if (!wanted.has(id)) await Notifications.cancelScheduledNotificationAsync(id);
  }
  for (const reminder of reminders) {
    if (have.has(reminder.id)) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.id,
      content: { title: reminder.title, body: reminder.body, data: reminder.data, sound: true },
      trigger: triggerFor(reminder),
    });
  }
}

// One change at a time: two syncs side by side would schedule things twice.
let queue: Promise<void> = Promise.resolve();

/** Keeps the phone's waiting reminders in step with everything that has a date. */
export function useScheduledReminders(): void {
  const familyId = useAuthStore((s) => s.familyId);
  const events = useFamilyStore((s) => s.events);
  const tasks = useFamilyStore((s) => s.tasks);
  const members = useFamilyStore((s) => s.members);
  const activeMemberId = useFamilyStore((s) => s.activeMemberId);
  const bills = useFinanceStore((s) => s.bills);
  const medications = useMedicationStore((s) => s.medications);
  const vehicles = useOperationsStore((s) => s.vehicles);
  const documents = useOperationsStore((s) => s.documents);
  const policies = useInsuranceStore((s) => s.policies);
  const pets = usePetStore((s) => s.pets);
  const petEvents = usePetStore((s) => s.events);
  const maintenance = useHomeMaintenanceStore((s) => s.tasks);
  const enabled = useAppStore((s) => s.settings.notifications);
  const prefs = useAppStore((s) => s.settings.notificationPrefs);
  const [resumed, setResumed] = useState(0);

  // Also catches notifications having just been allowed in Settings.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setResumed((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  const activeRole = members.find((m) => m.id === activeMemberId)?.role;
  useEffect(() => {
    if (familyId && (activeRole === 'parent' || activeRole === 'guardian')) refreshRecords(familyId);
  }, [familyId, activeRole, resumed]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const member = members.find((m) => m.id === activeMemberId);
      const isParent = member?.role === 'parent' || member?.role === 'guardian' || member?.isAdmin === true;
      // Signed out or switched off leaves nothing waiting.
      const reminders = familyId && enabled !== false
        ? buildReminders({
            now: new Date(), events, tasks, bills,
            memberId: activeMemberId ?? undefined, isParent, prefs: prefs ?? {},
            members, vehicles, documents, policies, pets, petEvents, maintenance,
            // Medications stay on the phone, so another account's may still be here.
            medications: medications.filter((m) => !m.familyId || m.familyId === familyId),
          })
        : [];
      queue = queue.then(() => sync(reminders)).catch((error) => {
        console.warn('[Reminders] could not update:', error);
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [familyId, events, tasks, members, activeMemberId, bills, enabled, prefs, resumed,
    medications, vehicles, documents, policies, pets, petEvents, maintenance]);
}
