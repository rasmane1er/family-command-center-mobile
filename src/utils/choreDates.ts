import { differenceInCalendarDays, format, parseISO } from 'date-fns';

// Chores are dated by the family's own calendar. An ISO timestamp is UTC, which
// moves to the next day in the evening for families west of London.
export const choreToday = (): string => format(new Date(), 'yyyy-MM-dd');

export const daysSinceDone = (date: string): number => differenceInCalendarDays(new Date(), parseISO(date));
