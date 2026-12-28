import { useBucketListStore } from '../useBucketListStore';

// The store once used a path and verbs the server does not have, so every
// item vanished as soon as it was added.

const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const sent = () => (global.fetch as jest.Mock).mock.calls.map(([url, init]) => ({
  path: new URL(url).pathname, method: init?.method ?? 'GET', body: init?.body && JSON.parse(init.body),
}));

const dream = {
  familyId: 'family-1', title: 'See the northern lights', category: 'travel' as const, targetYear: 2028,
  membersInterested: [], priority: 'high' as const, isCompleted: false, emoji: '🌌',
};
const saved = { ...dream, id: 'server-1', createdAt: '2026-12-27T00:00:00.000Z' };

beforeEach(() => {
  global.fetch = jest.fn();
  useBucketListStore.setState({ items: [] });
});

it('keeps an added item, with every field, under the server\'s id', async () => {
  (global.fetch as jest.Mock).mockResolvedValueOnce(reply({ item: saved }));
  await useBucketListStore.getState().addItem(dream);

  expect(useBucketListStore.getState().items).toEqual([saved]);
  expect(sent()).toEqual([{
    path: '/bucket-list', method: 'POST',
    body: { title: dream.title, category: 'travel', targetYear: 2028, membersInterested: [], priority: 'high', emoji: '🌌' },
  }]);
});

it('marks an item done with the verb the server accepts', async () => {
  useBucketListStore.setState({ items: [saved] });
  (global.fetch as jest.Mock).mockResolvedValueOnce(reply({ item: { ...saved, isCompleted: true } }));
  await useBucketListStore.getState().completeItem('server-1');

  expect(useBucketListStore.getState().items[0].isCompleted).toBe(true);
  expect(sent()[0]).toMatchObject({ path: '/bucket-list/server-1', method: 'PUT' });
});
