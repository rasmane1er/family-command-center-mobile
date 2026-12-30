import { addDays, addMonths, differenceInDays } from 'date-fns';
import type { Bill, RecurrenceType, Subscription } from '../types';
import { atNoon } from './calendarDates';

export const BILL_REPEATS: { value: RecurrenceType; label: string }[] = [
  { value: 'none', label: 'Once' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

/** Two weeks from today, until a date is picked. */
export const defaultDueDate = () => atNoon(addDays(new Date(), 14));

export function billStatusFor(due: Date): Bill['status'] {
  const days = differenceInDays(due, new Date());
  return days < 0 ? 'overdue' : days <= 5 ? 'due_soon' : 'upcoming';
}

/** One cycle from today, until a date is picked. */
export function defaultBillingDate(cycle: Subscription['billingCycle']): Date {
  return atNoon(addMonths(new Date(), cycle === 'monthly' ? 1 : cycle === 'quarterly' ? 3 : 12));
}
