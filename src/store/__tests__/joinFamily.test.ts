import { refreshAccessToken } from '../../api/client';
import { useAuthStore } from '../useAuthStore';
import { useJoinRequestsStore } from '../useJoinRequestsStore';
import { useOperationsStore } from '../useOperationsStore';

// Being let into a family (or removed from one) happens on someone else's
// phone. The next token refresh is how this one finds out.

const reply = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body });
let serverFamily = 'family-1';

beforeEach(async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) =>
    url.endsWith('/auth/refresh')
      ? reply({ accessToken: 'a', refreshToken: 'r', familyId: serverFamily })
      : reply({ family: { id: serverFamily }, members: [], tasks: [], items: [], rewards: [], events: [] }));
  const { secureStorage } = require('../../storage/secureStorage');
  await secureStorage.setToken('refresh_token', 'r');
  useAuthStore.setState({ familyId: 'family-1' });
  useJoinRequestsStore.setState({ askedAt: Date.now() });
  useOperationsStore.setState({ pantryItems: [{ id: 'old' } as any] });
});

it('switches to the new family and drops what the phone held for the old one', async () => {
  serverFamily = 'family-2';
  await refreshAccessToken();

  expect(useAuthStore.getState().familyId).toBe('family-2');
  expect(useOperationsStore.getState().pantryItems).toEqual([]);
  expect(useJoinRequestsStore.getState().askedAt).toBeNull();
});

it('leaves everything alone while the family is the same', async () => {
  serverFamily = 'family-1';
  await refreshAccessToken();

  expect(useOperationsStore.getState().pantryItems).toHaveLength(1);
  expect(useJoinRequestsStore.getState().askedAt).not.toBeNull();
});

it('does not count a second parent with their own sign-in toward the plan', () => {
  const { countAgainstPlan } = require('../../hooks/useSubscription');
  const owner = { role: 'parent', linkedUserId: 'u1' };
  const child = { role: 'child', linkedUserId: null };
  expect(countAgainstPlan([owner, child])).toBe(2);
  expect(countAgainstPlan([owner, child, { role: 'parent', linkedUserId: 'u2' }])).toBe(2);
  // A profile nobody signs in to still counts.
  expect(countAgainstPlan([owner, child, { role: 'parent', linkedUserId: null }])).toBe(3);
});
