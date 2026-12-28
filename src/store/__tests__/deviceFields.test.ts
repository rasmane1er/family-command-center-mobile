import * as financeAccountService from '../../services/financeAccountService';
import { useFamilyStore } from '../useFamilyStore';
import { useFinanceStore } from '../useFinanceStore';

const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const serverMember = (id: string, role: string, extra = {}) => ({ id, role, name: id, familyId: 'f1', ...extra });

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue(reply({
    family: { id: 'f1' },
    members: [serverMember('mum', 'parent', { linkedUserId: 'u1' }), serverMember('kid', 'child')],
  }));
});

it('keeps a profile PIN through a refresh and gives a child the child permission list', async () => {
  useFamilyStore.setState({ members: [{ id: 'kid', role: 'child', isPinProtected: true, pin: '1234' } as any] });

  await useFamilyStore.getState().fetchFromServer();

  const [mum, kid] = useFamilyStore.getState().members;
  expect(kid).toMatchObject({ isPinProtected: true, pin: '1234', isLocalProfile: true });
  expect(kid.permissions.viewFinance).toBe(false);
  expect(mum.permissions.viewFinance).toBe(true);
  expect(mum.isPinProtected).toBe(false);
});

it('confirms a corrected account balance, and only when it changed', async () => {
  const confirm = jest.spyOn(financeAccountService, 'confirmAccountBalance').mockResolvedValue({} as any);
  jest.spyOn(financeAccountService, 'updateAccountRemote').mockResolvedValue({} as any);
  useFinanceStore.setState({ accounts: [{ id: 'a1', name: 'Main', type: 'checking', balance: 100 } as any] });
  const settle = () => new Promise((r) => setImmediate(r));

  useFinanceStore.getState().updateAccount('a1', { name: 'Everyday', balance: 100 });
  await settle();
  expect(confirm).not.toHaveBeenCalled();

  useFinanceStore.getState().updateAccount('a1', { balance: 250 });
  await settle();
  expect(confirm).toHaveBeenCalledWith('a1', 250);
});
