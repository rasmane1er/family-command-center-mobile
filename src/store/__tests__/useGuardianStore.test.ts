import { Alert } from 'react-native';
import i18next from 'i18next';
import family from '../../i18n/locales/en/family';
import { useGuardianStore } from '../useGuardianStore';
import type { ChildDevice } from '../../types';

// Smoke tests for the child-device pairing flow: RegisterChildDeviceScreen
// calls registerThisDevice() to get a pairing code, then the parent enters
// that code on EnterPairingCodeScreen which calls pairWithCode(). A
// regression here (wrong endpoint, wrong body shape, response fields
// renamed) silently breaks the entire guardian/parental-controls feature
// since there's no other path to link a child device to the family.

function mockFetchOnce(status: number, body: unknown) {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  });
}

const mockDevice: ChildDevice = {
  id: 'device-1',
  familyId: 'family-1',
  memberId: 'member-1',
  deviceName: "Kid's iPhone",
  platform: 'ios',
  status: 'offline',
  batteryLevel: 100,
  lastSeen: new Date().toISOString(),
  isPaired: true,
  createdAt: new Date().toISOString(),
  controlMode: 'normal',
  webFilterEnabled: false,
  blockedApps: null,
};

beforeEach(() => {
  global.fetch = jest.fn();
  useGuardianStore.setState({ devices: [], thisDeviceId: null, myPairingCode: null });
});

describe('useGuardianStore.registerThisDevice', () => {
  it('hits POST /guardian/devices/register and stores the returned pairing code', async () => {
    mockFetchOnce(200, { device: mockDevice, pairingCode: '123456' });

    const code = await useGuardianStore.getState().registerThisDevice({
      deviceName: "Kid's iPhone",
      platform: 'ios',
      memberId: 'member-1',
    });

    expect(code).toBe('123456');
    const [url, options] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toMatch(/\/guardian\/devices\/register$/);
    const body = JSON.parse(options.body);
    expect(body).toEqual({ deviceName: "Kid's iPhone", platform: 'ios', memberId: 'member-1' });

    expect(useGuardianStore.getState().devices).toContainEqual(mockDevice);
    expect(useGuardianStore.getState().thisDeviceId).toBe('device-1');
    expect(useGuardianStore.getState().myPairingCode).toBe('123456');
  });
});

describe('useGuardianStore.pairWithCode', () => {
  it('hits POST /guardian/devices/pair, then reloads the device list', async () => {
    mockFetchOnce(200, {
      deviceId: 'device-1',
      accessToken: 'child-access-token',
      memberId: 'member-1',
      familyId: 'family-1',
      childName: 'Kid',
      avatarColor: '#4A8FD9',
    });
    mockFetchOnce(200, { devices: [mockDevice] });

    const deviceId = await useGuardianStore.getState().pairWithCode('123456');

    expect(deviceId).toBe('device-1');
    const calls = (global.fetch as jest.Mock).mock.calls;
    expect(calls[0][0]).toMatch(/\/guardian\/devices\/pair$/);
    expect(JSON.parse(calls[0][1].body)).toEqual({ pairingCode: '123456' });
    expect(calls[1][0]).toMatch(/\/guardian\/devices$/);

    expect(useGuardianStore.getState().devices).toEqual([mockDevice]);
  });

  it('propagates a rejection (e.g. expired/invalid code) instead of silently succeeding', async () => {
    mockFetchOnce(400, { error: 'Invalid or expired pairing code' });

    await expect(useGuardianStore.getState().pairWithCode('000000')).rejects.toBeTruthy();
    expect(useGuardianStore.getState().devices).toEqual([]);
  });
});

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('useGuardianStore.addScreenTimeRule', () => {
  it('switches the row to the server id and still accepts the local id', async () => {
    useGuardianStore.setState({ screenTimeRules: [] });
    const rule = {
      id: 'str-local', familyId: 'family-1', memberId: 'member-1', label: 'Rule',
      dailyLimitMinutes: 0, scheduledDowntime: [], blockedApps: [], allowedApps: [],
      isActive: true, createdAt: new Date().toISOString(),
    };
    mockFetchOnce(200, { rule: { ...rule, id: 'server-1' } });
    mockFetchOnce(200, { rule: { ...rule, id: 'server-1' } });
    mockFetchOnce(200, { rule: { ...rule, id: 'server-1' } });

    useGuardianStore.getState().addScreenTimeRule(rule);
    // Edit while the create is still in flight must survive its response.
    useGuardianStore.getState().updateScreenTimeRule('str-local', { dailyLimitMinutes: 60 });
    await flush();

    expect(useGuardianStore.getState().screenTimeRules).toEqual([
      expect.objectContaining({ id: 'server-1', dailyLimitMinutes: 60 }),
    ]);

    // A caller still holding the local id after the swap.
    useGuardianStore.getState().updateScreenTimeRule('str-local', { isActive: false });
    await flush();

    expect(useGuardianStore.getState().screenTimeRules[0].isActive).toBe(false);
    const calls = (global.fetch as jest.Mock).mock.calls;
    expect(calls[2][0]).toMatch(/\/guardian\/screen-time\/server-1$/);
  });
});

describe('useGuardianStore.sendCommand', () => {
  const online: ChildDevice = { ...mockDevice, status: 'online' };
  const command = {
    id: 'cmd-server', familyId: 'family-1', deviceId: 'device-1', type: 'lock',
    sentAt: new Date().toISOString(), status: 'pending',
  };

  beforeAll(async () => {
    await i18next.init({ lng: 'en', resources: { en: { family } }, interpolation: { escapeValue: false } });
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useGuardianStore.setState({ devices: [online], pendingCommands: [] });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('keeps an offline device offline while still switching its mode', async () => {
    useGuardianStore.setState({ devices: [{ ...mockDevice, controlMode: 'locked' }] });
    mockFetchOnce(201, { command: { ...command, type: 'unlock' }, deviceOffline: true });

    const sent = useGuardianStore.getState().sendCommand('device-1', 'unlock');

    expect(useGuardianStore.getState().devices[0]).toMatchObject({ status: 'offline', controlMode: 'normal' });
    await expect(sent).resolves.toBe(true);
  });

  it('alerts and re-reads the device when the child reports failure', async () => {
    mockFetchOnce(201, { command });
    mockFetchOnce(200, { command: { ...command, status: 'failed' } });
    mockFetchOnce(200, { devices: [online] });

    await useGuardianStore.getState().sendCommand('device-1', 'lock');
    await jest.advanceTimersByTimeAsync(3000);

    expect(useGuardianStore.getState().pendingCommands[0].status).toBe('failed');
    expect(useGuardianStore.getState().devices[0].controlMode).toBe('normal');
    expect(Alert.alert).toHaveBeenCalledWith('Command Failed', expect.stringContaining('"Lock"'));
  });

  it('stops showing "sending" and tells the parent when nothing comes back', async () => {
    (global.fetch as jest.Mock).mockImplementation(async (url: string) => {
      const body = url.endsWith('/command') ? { command }
        : url.endsWith('/devices') ? { devices: [online] }
        : { command };
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
    });

    await useGuardianStore.getState().sendCommand('device-1', 'lock');
    await jest.advanceTimersByTimeAsync(20 * 3000);

    expect(useGuardianStore.getState().pendingCommands[0].status).toBe('unconfirmed');
    expect(Alert.alert).toHaveBeenCalledWith('No Confirmation Yet', expect.stringContaining("Kid's iPhone"));
  });
});
