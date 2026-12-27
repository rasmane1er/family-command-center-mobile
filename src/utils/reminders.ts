/**
 * Which reminders the phone should have waiting. They are handed to the system
 * ahead of time so they arrive while the app is closed.
 */
import type { Bill, CalendarEvent, Document, RecurrenceType, Task, Vehicle } from '../types';
import type { MaintenanceTask } from '../store/useHomeMaintenanceStore';
import type { InsurancePolicy } from '../store/useInsuranceStore';
import type { Medication } from '../store/useMedicationStore';
import type { Pet, PetEvent } from '../store/usePetStore';

export interface Reminder {
  id: string;
  at: Date;
  title: string;
  body: string;
  // Set on one that repeats at the hour and minute of `at`, its next time.
  repeat?: { every: 'day' | 'week' };
  data: { type: ReminderType };
}

export type ReminderType =
  | 'event_reminder' | 'task_reminder' | 'bill_reminder' | 'medication_reminder' | 'refill_reminder'
  | 'vehicle_reminder' | 'document_reminder' | 'insurance_reminder' | 'pet_reminder' | 'maintenance_reminder';

export interface ReminderInput {
  now: Date;
  events: CalendarEvent[];
  tasks: Task[];
  bills: Bill[];
  memberId?: string;
  isParent: boolean;
  prefs: Record<string, boolean>;
  members?: Array<{ id: string; name: string }>;
  medications?: Medication[];
  vehicles?: Vehicle[];
  documents?: Document[];
  policies?: InsurancePolicy[];
  pets?: Pet[];
  petEvents?: PetEvent[];
  maintenance?: MaintenanceTask[];
}

export const REMINDER_PREFIX = 'rem:';
const HORIZON_DAYS = 30;
// iOS keeps at most 64 waiting notifications per app.
const MAX_REMINDERS = 50;
const MORNING_HOUR = 9;
const DEFAULT_EVENT_LEAD_MINUTES = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

// A date-only value must be read as a day on this phone: `new Date('2026-12-28')`
// is midnight UTC, which is the evening before in the Americas.
function localDay(value: string): Date | null {
  // Vehicle and medication dates are typed or scanned as MM/DD/YYYY.
  const us = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) return new Date(+us[3], +us[1] - 1, +us[2]);
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = match ? new Date(+match[1], +match[2] - 1, +match[3]) : new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

function atTime(day: Date, time: string | undefined): Date {
  const match = time?.trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/);
  let hours = MORNING_HOUR;
  let minutes = 0;
  if (match) {
    hours = Number(match[1]);
    minutes = Number(match[2]);
    const half = match[3]?.toUpperCase();
    if (half === 'PM' && hours < 12) hours += 12;
    if (half === 'AM' && hours === 12) hours = 0;
  }
  const result = new Date(day);
  result.setHours(hours, minutes, 0, 0);
  return result;
}

function step(date: Date, recurrence: RecurrenceType, times: number): Date {
  const next = new Date(date);
  if (recurrence === 'daily') next.setDate(next.getDate() + times);
  if (recurrence === 'weekly') next.setDate(next.getDate() + 7 * times);
  if (recurrence === 'monthly') next.setMonth(next.getMonth() + times);
  if (recurrence === 'yearly') next.setFullYear(next.getFullYear() + times);
  return next;
}

// The starts of an event between now and the horizon.
function occurrences(start: Date, recurrence: RecurrenceType, now: Date): Date[] {
  const until = now.getTime() + HORIZON_DAYS * DAY_MS;
  if (!recurrence || recurrence === 'none') return start.getTime() <= until ? [start] : [];
  const found: Date[] = [];
  for (let i = 0; i < 4000 && found.length < 7; i++) {
    const next = step(start, recurrence, i);
    if (next.getTime() > until) break;
    // A day of slack so a reminder set ahead of today's occurrence is kept.
    if (next.getTime() >= now.getTime() - DAY_MS) found.push(next);
  }
  return found;
}

const clock = (date: Date): string =>
  date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const when = (days: number): string => (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`);

/** "8:00" or "8:00 PM" as hours and minutes; null when it is not a time. */
export function parseTime(value: string | undefined): { hours: number; minutes: number } | null {
  const match = value?.trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const half = match[3]?.toUpperCase();
  if (half === 'PM' && hours < 12) hours += 12;
  if (half === 'AM' && hours === 12) hours = 0;
  return hours < 24 && minutes < 60 ? { hours, minutes } : null;
}

type Add = (key: string, at: Date, title: string, body: string, type: ReminderType, repeat?: Reminder['repeat']) => void;

// Doses at the time the user chose. Without an end date the phone repeats them
// itself, so they keep coming even if the app is not opened for weeks.
function addMedications(input: ReminderInput, add: Add): void {
  const { now, memberId, isParent, members = [] } = input;
  for (const med of input.medications ?? []) {
    const time = parseTime(med.reminderTime);
    if (!med.isActive || !time || med.frequency === 'as_needed') continue;
    if (!isParent && med.memberId !== memberId) continue;

    const start = new Date(med.startDate);
    const first = isNaN(start.getTime()) ? now : start;
    const end = med.endDate ? localDay(med.endDate) : null;
    end?.setHours(23, 59, 59, 999);
    const owner = med.memberId === memberId ? undefined : members.find((m) => m.id === med.memberId)?.name;
    const body = `${owner ? `${owner}: ` : ''}${med.name} · ${med.dosage}`;
    const hours = med.frequency === 'twice_daily' ? [time.hours, (time.hours + 12) % 24] : [time.hours];

    for (const hour of hours) {
      // The coming days on which this dose is due.
      const due: Date[] = [];
      for (let i = 0; i <= HORIZON_DAYS && due.length < 7; i++) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour, time.minutes);
        if (day.getTime() <= now.getTime() || (end && day > end)) continue;
        if (med.frequency === 'weekly' && day.getDay() !== first.getDay()) continue;
        if (med.frequency === 'monthly' && day.getDate() !== first.getDate()) continue;
        due.push(day);
      }
      const key = `med:${med.id}:${hour}:${time.minutes}`;
      const title = '💊 Time for medication';
      const repeats = !end && first.getTime() <= now.getTime() && med.frequency !== 'monthly';
      if (repeats && due.length > 0) {
        add(key, due[0], title, body, 'medication_reminder', { every: med.frequency === 'weekly' ? 'week' : 'day' });
      } else {
        for (const day of due) add(key, day, title, body, 'medication_reminder');
      }
    }
  }
}

// Things with a date: each is announced a set number of days ahead, at 9:00.
function addDated(input: ReminderInput, add: Add): void {
  const { memberId, isParent, pets = [] } = input;
  const dated = (
    key: string, date: string | undefined, leads: number[], title: string,
    body: (ahead: string) => string, type: ReminderType,
  ) => {
    const day = date ? localDay(date) : null;
    if (!day) return;
    for (const lead of leads) {
      const at = new Date(day);
      at.setDate(at.getDate() - lead);
      add(`${key}:${lead}`, atTime(at, undefined), title, body(when(lead)), type);
    }
  };

  for (const med of input.medications ?? []) {
    if (!med.isActive || (!isParent && med.memberId !== memberId)) continue;
    dated(`refill:${med.id}`, med.refillDate, [3, 0], '💊 Refill due', (ahead) => `${med.name}: ${ahead}`, 'refill_reminder');
  }

  // Household records are the parents' business.
  if (!isParent) return;

  for (const vehicle of input.vehicles ?? []) {
    const name = `${vehicle.year} ${vehicle.make} ${vehicle.model}`;
    dated(`car-insurance:${vehicle.id}`, vehicle.insuranceExpiry, [14, 1], '🚗 Vehicle insurance expires', (ahead) => `${name}: ${ahead}`, 'vehicle_reminder');
    dated(`car-registration:${vehicle.id}`, vehicle.registrationExpiry, [14, 1], '🚗 Vehicle registration expires', (ahead) => `${name}: ${ahead}`, 'vehicle_reminder');
    dated(`car-service:${vehicle.id}`, vehicle.nextService, [1], '🔧 Vehicle service due', (ahead) => `${name}: ${ahead}`, 'vehicle_reminder');
  }
  for (const document of input.documents ?? []) {
    // A sensitive document is not named on the lock screen.
    const name = document.isSensitive ? 'One of your documents' : document.title;
    dated(`doc:${document.id}`, document.expiryDate, [30, 7, 1], '📄 Document expiring', (ahead) => `${name}: ${ahead}`, 'document_reminder');
  }
  for (const policy of input.policies ?? []) {
    if (!policy.isActive) continue;
    dated(`policy:${policy.id}`, policy.renewalDate, [14, 1], '🛡️ Insurance renewal', (ahead) => `${policy.provider} ${policy.type} insurance renews ${ahead}`, 'insurance_reminder');
  }
  for (const event of input.petEvents ?? []) {
    if (event.isDone) continue;
    const pet = pets.find((p) => p.id === event.petId)?.name ?? 'Your pet';
    dated(`pet:${event.id}`, event.date, [1, 0], `🐾 ${event.title}`, (ahead) => `${pet}: ${ahead}`, 'pet_reminder');
  }
  for (const task of input.maintenance ?? []) {
    if (task.status === 'done') continue;
    dated(`home:${task.id}`, task.dueDate, [0], '🏠 Home maintenance due', () => task.title, 'maintenance_reminder');
  }
}

export function buildReminders(input: ReminderInput): Reminder[] {
  const { now, events, tasks, bills, memberId, isParent, prefs } = input;
  const reminders: Reminder[] = [];
  const add: Add = (key, at, title, body, type, repeat) => {
    if (at.getTime() <= now.getTime() || at.getTime() > now.getTime() + HORIZON_DAYS * DAY_MS) return;
    // The time and text are part of the id, so an edit replaces the reminder.
    // A repeating one keeps the same id from one day to the next.
    const time = repeat ? `every-${repeat.every}-${repeat.every === 'week' ? at.getDay() : ''}` : at.getTime();
    reminders.push({ id: `${REMINDER_PREFIX}${key}:${time}:${title}:${body}`, at, title, body, repeat, data: { type } });
  };

  if (prefs.eventReminders !== false) {
    for (const event of events) {
      const start = event.allDay ? localDay(event.startDate) : new Date(event.startDate);
      if (!start || isNaN(start.getTime())) continue;
      for (const when of occurrences(start, event.recurrence, now)) {
        if (event.allDay) {
          add(`event:${event.id}`, atTime(when, undefined), `📅 ${event.title}`, 'Today', 'event_reminder');
        } else {
          const lead = event.reminder ?? DEFAULT_EVENT_LEAD_MINUTES;
          add(
            `event:${event.id}`,
            new Date(when.getTime() - lead * 60_000),
            `📅 ${event.title}`,
            `Starts at ${clock(when)}${event.location ? ` · ${event.location}` : ''}`,
            'event_reminder',
          );
        }
      }
    }
  }

  if (prefs.taskReminders !== false) {
    for (const task of tasks) {
      if (task.status === 'completed' || task.status === 'pending_approval' || !task.dueDate) continue;
      if (!isParent && !(memberId && task.assignedTo?.includes(memberId))) continue;
      const day = localDay(task.dueDate);
      if (day) add(`task:${task.id}`, atTime(day, task.dueTime), '⏰ Task due today', task.title, 'task_reminder');
    }
  }

  if (isParent && prefs.billReminders !== false) {
    for (const bill of bills) {
      if (bill.status === 'paid' || !bill.dueDate) continue;
      const day = localDay(bill.dueDate);
      if (!day) continue;
      const dayBefore = new Date(day);
      dayBefore.setDate(dayBefore.getDate() - 1);
      add(
        `bill:${bill.id}`,
        atTime(dayBefore, undefined),
        '💳 Bill due tomorrow',
        `${bill.name} ($${bill.amount.toLocaleString()})${bill.isAutoPay ? ' · autopay' : ''}`,
        'bill_reminder',
      );
    }
  }

  addMedications(input, add);
  addDated(input, add);

  return reminders.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_REMINDERS);
}
