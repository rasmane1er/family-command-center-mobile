import { choreToday, daysSinceDone } from '../choreDates';

// Chores were dated in UTC, so in the evening a finished chore came due again.
afterEach(() => jest.useRealTimers());

it('uses the date on this phone from morning to midnight', () => {
  for (const hour of [0, 12, 23]) {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 28, hour, 30));
    expect(choreToday()).toBe('2026-12-28');
    expect(daysSinceDone('2026-12-28')).toBe(0);
    expect(daysSinceDone('2026-12-27')).toBe(1);
    expect(daysSinceDone('2026-12-21')).toBe(7);
  }
});
