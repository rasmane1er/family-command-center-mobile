import { buildReminders, type ReminderInput } from '../reminders';

const now = new Date(2026, 11, 26, 12, 0);
const base: ReminderInput = { now, events: [], tasks: [], bills: [], isParent: true, prefs: {} };
const event = (extra: object) => ({
  id: 'e1', title: 'Dentist', startDate: new Date(2026, 11, 27, 15, 0).toISOString(), endDate: '',
  allDay: false, recurrence: 'none', ...extra,
}) as any;
const task = (extra: object) => ({ id: 't1', title: 'Homework', status: 'pending', dueDate: '2026-12-28', ...extra }) as any;
const bill = (extra: object) => ({ id: 'b1', name: 'Water', amount: 40, status: 'upcoming', dueDate: '2026-12-30', ...extra }) as any;

describe('buildReminders', () => {
  it('reminds 30 minutes before an event, or as early as the event asks', () => {
    expect(buildReminders({ ...base, events: [event({})] })[0].at).toEqual(new Date(2026, 11, 27, 14, 30));
    expect(buildReminders({ ...base, events: [event({ reminder: 60 })] })[0].at).toEqual(new Date(2026, 11, 27, 14, 0));
  });

  it('reads a due date as that day on this phone', () => {
    const [reminder] = buildReminders({ ...base, tasks: [task({ dueDate: '2026-12-28T00:00:00.000Z' })] });
    expect(reminder.at).toEqual(new Date(2026, 11, 28, 9, 0));
  });

  it('reminds parents of a bill the day before', () => {
    expect(buildReminders({ ...base, bills: [bill({})] })[0].at).toEqual(new Date(2026, 11, 29, 9, 0));
    expect(buildReminders({ ...base, isParent: false, bills: [bill({})] })).toHaveLength(0);
  });

  it('gives a child only their own tasks', () => {
    const tasks = [task({ assignedTo: ['kid'] }), task({ id: 't2', assignedTo: ['other'] })];
    expect(buildReminders({ ...base, tasks, isParent: false, memberId: 'kid' })).toHaveLength(1);
  });

  it('skips what is done, past or switched off', () => {
    expect(buildReminders({ ...base, tasks: [task({ status: 'completed' })], bills: [bill({ status: 'paid' })] })).toHaveLength(0);
    expect(buildReminders({ ...base, tasks: [task({ dueDate: '2026-12-01' })] })).toHaveLength(0);
    expect(buildReminders({ ...base, events: [event({})], prefs: { eventReminders: false } })).toHaveLength(0);
  });

  it('repeats a weekly event and never exceeds the iPhone limit', () => {
    const weekly = buildReminders({ ...base, events: [event({ recurrence: 'weekly' })] });
    expect(weekly.length).toBeGreaterThanOrEqual(4);
    const many = Array.from({ length: 30 }, (_, i) => event({ id: `e${i}`, recurrence: 'daily' }));
    expect(buildReminders({ ...base, events: many })).toHaveLength(50);
  });

  it('changes the id when the event moves, so the old reminder is replaced', () => {
    const [before] = buildReminders({ ...base, events: [event({})] });
    const [after] = buildReminders({ ...base, events: [event({ startDate: new Date(2026, 11, 27, 16, 0).toISOString() })] });
    expect(after.id).not.toBe(before.id);
  });
});

// `now` is Saturday 26 December 2026, noon.
describe('medication reminders', () => {
  const med = (extra: object) => ({
    id: 'm1', memberId: 'kid', name: 'Ibuprofen', dosage: '200mg', frequency: 'daily', isActive: true,
    startDate: '2026-12-01T10:00:00.000Z', reminderTime: '09:00', ...extra,
  }) as any;
  const build = (extra: object, input: Partial<ReminderInput> = {}) =>
    buildReminders({ ...base, medications: [med(extra)], ...input });

  it('lets the phone repeat a dose that has no end date', () => {
    const [reminder, ...others] = build({});
    expect(others).toHaveLength(0);
    expect(reminder.at).toEqual(new Date(2026, 11, 27, 9, 0));
    expect(reminder.repeat).toEqual({ every: 'day' });
  });

  it('keeps the same id as the days pass', () => {
    expect(build({}, { now: new Date(2026, 11, 29, 12, 0) })[0].id).toBe(build({})[0].id);
  });

  it('gives twice a day two times, twelve hours apart', () => {
    expect(build({ frequency: 'twice_daily' }).map((r) => r.at.getHours())).toEqual([21, 9]);
  });

  it('repeats a weekly one on the weekday it started', () => {
    const [reminder] = build({ frequency: 'weekly' });
    expect(reminder.repeat).toEqual({ every: 'week' });
    expect(reminder.at.getDay()).toBe(new Date('2026-12-01T10:00:00.000Z').getDay());
  });

  it('stops at the end date', () => {
    const reminders = build({ endDate: '2026-12-28' });
    expect(reminders.map((r) => r.at.getDate())).toEqual([27, 28]);
    expect(reminders.every((r) => !r.repeat)).toBe(true);
  });

  it('stays quiet without a time, when stopped, or when taken as needed', () => {
    expect(build({ reminderTime: undefined })).toHaveLength(0);
    expect(build({ reminderTime: '25:00' })).toHaveLength(0);
    expect(build({ isActive: false })).toHaveLength(0);
    expect(build({ frequency: 'as_needed' })).toHaveLength(0);
  });

  it('names the person for a parent, and keeps a child to their own', () => {
    expect(build({}, { members: [{ id: 'kid', name: 'Ava' }] })[0].body).toBe('Ava: Ibuprofen · 200mg');
    expect(build({}, { isParent: false, memberId: 'other' })).toHaveLength(0);
    expect(build({}, { isParent: false, memberId: 'kid' })).toHaveLength(1);
  });

  it('warns three days before a refill and on the day', () => {
    const reminders = build({ reminderTime: undefined, refillDate: '01/05/2027' });
    expect(reminders.map((r) => r.at)).toEqual([new Date(2027, 0, 2, 9, 0), new Date(2027, 0, 5, 9, 0)]);
    expect(reminders[0].data.type).toBe('refill_reminder');
  });
});

describe('household reminders', () => {
  const records = {
    vehicles: [{ id: 'v1', make: 'Honda', model: 'Fit', year: 2020, insuranceExpiry: '01/15/2027', registrationExpiry: '2027-01-10', nextService: '12/30/2026' }],
    documents: [{ id: 'd1', title: 'Passport', isSensitive: true, expiryDate: '2027-01-02' }],
    policies: [{ id: 'p1', provider: 'Acme', type: 'home', isActive: true, renewalDate: '2027-01-12' }],
    pets: [{ id: 'pet1', name: 'Rex' }],
    petEvents: [{ id: 'e1', petId: 'pet1', title: 'Vaccine', date: '2026-12-28', isDone: false }],
    maintenance: [{ id: 'h1', title: 'Change filter', status: 'pending', dueDate: '2026-12-31' }],
  } as unknown as Partial<ReminderInput>;

  it('covers vehicles, documents, insurance, pets and the home', () => {
    const reminders = buildReminders({ ...base, ...records });
    expect([...new Set(reminders.map((r) => r.data.type))].sort()).toEqual(
      ['document_reminder', 'insurance_reminder', 'maintenance_reminder', 'pet_reminder', 'vehicle_reminder'],
    );
    expect(reminders.filter((r) => r.data.type === 'pet_reminder').map((r) => r.body)).toEqual(['Rex: tomorrow', 'Rex: today']);
  });

  it('does not put a sensitive document title on the lock screen', () => {
    const reminders = buildReminders({ ...base, ...records });
    expect(JSON.stringify(reminders)).not.toContain('Passport');
  });

  it('is only for parents', () => {
    expect(buildReminders({ ...base, ...records, isParent: false })).toHaveLength(0);
  });
});
