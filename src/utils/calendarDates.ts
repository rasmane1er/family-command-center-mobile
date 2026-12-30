import { eachDayOfInterval, endOfMonth, endOfWeek, startOfMonth, startOfWeek } from 'date-fns';
import { ar, de, enUS, es, fr, it, ja, ko, ptBR, zhCN } from 'date-fns/locale';
import type { Locale } from 'date-fns';

export const DATE_LOCALES: Record<string, Locale> = { ar, de, en: enUS, es, fr, it, ja, ko, pt: ptBR, zh: zhCN };

/** Midday, so the day stays the same once it is sent to the server as UTC. */
export function atNoon(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
}

/** Every day shown on a month's page, including the ends of the weeks around it. */
export function monthGrid(month: Date, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6 = 0): Date[] {
  return eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn }),
  });
}
