const mockApiRequest = jest.fn();
jest.mock('../../api/client', () => {
  class ApiRequestError extends Error {
    status: number;
    constructor(code: number) {
      super('API error');
      this.status = code;
    }
  }
  return { apiRequest: (...args: unknown[]) => mockApiRequest(...args), ApiRequestError };
});

let mockQueue: { id: string; entity: string }[] = [];
jest.mock('../syncQueue', () => ({
  syncQueue: {
    all: () => mockQueue,
    remove: (id: string) => {
      mockQueue = mockQueue.filter((item) => item.id !== id);
    },
  },
}));

const load = () => {
  let loaded!: typeof import('../processSyncQueue') & { ApiRequestError: any };
  jest.isolateModules(() => {
    loaded = { ...require('../processSyncQueue'), ApiRequestError: require('../../api/client').ApiRequestError };
  });
  return loaded;
};
const items = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `n${i}`, entity: 'notifications' }));
const sent = () => mockApiRequest.mock.calls.map(([, options]) => JSON.parse(options.body).id);

beforeEach(() => {
  mockApiRequest.mockReset().mockResolvedValue({});
  mockQueue = [];
});

it('sends each queued change once when many runs are asked for at once', async () => {
  const { processSyncQueue } = load();
  mockQueue = items(20);

  await Promise.all(Array.from({ length: 20 }, () => processSyncQueue()));

  expect(sent()).toEqual(items(20).map((i) => i.id));
  expect(mockQueue).toEqual([]);
});

it('picks up a change queued while it was sending', async () => {
  const { processSyncQueue } = load();
  mockQueue = items(1);
  mockApiRequest.mockImplementationOnce(async () => {
    mockQueue.push({ id: 'late', entity: 'notifications' });
    void processSyncQueue();
  });

  await processSyncQueue();

  expect(sent()).toEqual(['n0', 'late']);
});

it('stops sending for a while once the server says there were too many', async () => {
  const { processSyncQueue, ApiRequestError } = load();
  mockQueue = items(3);
  mockApiRequest.mockRejectedValue(new ApiRequestError(429));

  await processSyncQueue();
  await processSyncQueue();

  expect(mockApiRequest).toHaveBeenCalledTimes(1);
  expect(mockQueue).toHaveLength(3);
});

it('drops a change the server will never accept, so the rest still go', async () => {
  const { processSyncQueue, ApiRequestError } = load();
  mockQueue = items(2);
  mockApiRequest.mockRejectedValueOnce(new ApiRequestError(400));

  await processSyncQueue();

  expect(sent()).toEqual(['n0', 'n1']);
  expect(mockQueue).toEqual([]);
});
