import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { Alert } from 'react-native';
import i18n from 'i18next';
import { mmkvStorage } from '../storage/mmkvStorage';
import { captureError } from '../config/sentry';

import type {
  ChildDevice,
  GeofenceZone,
  ScreenTimeRule,
  AppUsageEntry,
  SOSAlert,
  ParentApprovalRequest,
  GuardianCommand,
} from '../types';
import * as guardianService from '../services/guardianService';

// pendingCommands is in-memory only (not persisted, see partialize below),
// but it's never trimmed on its own — completed/failed commands are only
// status-flipped, so a long-running app session keeps growing this array
// forever and it's iterated on every hydrate() call. Trim resolved
// (executed/failed) entries first, oldest-first, and never drop anything
// still 'pending' since that's load-bearing for the optimistic-update flow.
const MAX_PENDING_COMMANDS = 200;
function trimPendingCommands(commands: GuardianCommand[]): GuardianCommand[] {
  if (commands.length <= MAX_PENDING_COMMANDS) return commands;
  const pending = commands.filter((c) => c.status === 'pending');
  const resolved = commands.filter((c) => c.status !== 'pending');
  const keepResolved = resolved.slice(-Math.max(0, MAX_PENDING_COMMANDS - pending.length));
  return [...keepResolved, ...pending];
}

// Polls a just-sent command's real status until the child device resolves it
// (or we give up), then reconciles the local pendingCommands entry. This is
// the piece that was missing entirely: useGuardianCommandPolling.ts only
// reconciles pendingCommands when THIS device is itself registered as a
// child (thisDeviceId set), which is never true on the guardian's own
// phone — so a command sent from ChildDeviceDetailScreen previously just
// sat at status:'pending' in the UI forever, with zero visible feedback on
// whether the child device actually got it.
const COMMAND_POLL_INTERVAL_MS = 3000;
const COMMAND_POLL_MAX_ATTEMPTS = 20; // ~60s — long enough to cover a normal poll/push round-trip
// The child only acks open_app_picker once someone has finished choosing apps
// on that phone, so wait longer for it.
const APP_PICKER_POLL_MAX_ATTEMPTS = 100; // ~5 min

async function pollCommandResolution(serverCommandId: string, localId: string, deviceOffline: boolean): Promise<void> {
  const findLocal = () => useGuardianStore.getState().pendingCommands.find((c) => c.id === localId);
  const sent = findLocal();
  if (!sent) return;
  const isAppPicker = sent.type === 'open_app_picker';
  const maxAttempts = isAppPicker ? APP_PICKER_POLL_MAX_ATTEMPTS : COMMAND_POLL_MAX_ATTEMPTS;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, COMMAND_POLL_INTERVAL_MS));
    // Entry gone (stores reset on sign-out) — nothing left to report on.
    if (!findLocal()) return;
    try {
      const { command } = await guardianService.fetchCommandStatus(serverCommandId);
      if (command.status === 'executed') {
        useGuardianStore.getState().markCommandExecuted(localId);
        return;
      }
      if (command.status === 'failed' || command.status === 'expired') {
        useGuardianStore.getState().markCommandFailed(localId);
        await resyncDevices();
        alertCommandProblem('failed', sent.deviceId, sent.type);
        return;
      }
      // still 'pending' — keep polling
    } catch {
      // transient network/API error — keep trying until the attempt cap
    }
  }

  // Gave up without a resolution. Not a definite failure (the command stays
  // queued server-side), but it must not read "Sending…" forever.
  useGuardianStore.setState((s) => ({
    pendingCommands: s.pendingCommands.map((c) => (c.id === localId ? { ...c, status: 'unconfirmed' } : c)),
  }));
  await resyncDevices();
  // Already told at send time: "queued" for an unreachable device, or "finish
  // on the child's phone" for the app picker.
  if (!deviceOffline && !isAppPicker) alertCommandProblem('unconfirmed', sent.deviceId, sent.type);
}

// Re-reads device state so optimistic values don't outlive a failed command.
async function resyncDevices(): Promise<void> {
  try {
    await useGuardianStore.getState().refreshDevices();
  } catch {
    // offline — the next hydrate() will catch up
  }
}

function alertCommandProblem(kind: 'failed' | 'unconfirmed', deviceId: string, type: string): void {
  const tr = (key: string, options?: Record<string, unknown>) =>
    i18n.t(`family.screens.guardianCommands.${key}`, { ns: 'family', ...options }) as string;
  const device = useGuardianStore.getState().devices.find((d) => d.id === deviceId);
  const values = {
    command: tr(`types.${type}`, { defaultValue: type }),
    device: device?.deviceName ?? tr('unknownDevice'),
  };
  Alert.alert(tr(`${kind}Title`), tr(`${kind}Msg`, values));
}

// The device fields a command is expected to change, applied before the server
// or the child has answered.
function optimisticDevicePatch(type: string): Partial<ChildDevice> | undefined {
  switch (type) {
    case 'lock': return { status: 'restricted', controlMode: 'locked' };
    case 'school_on': return { status: 'school_mode', controlMode: 'school' };
    case 'bedtime_on': return { status: 'bedtime', controlMode: 'bedtime' };
    case 'unlock':
    case 'school_off':
    case 'bedtime_off': return { status: 'online', controlMode: 'normal' };
    case 'web_filter_on': return { webFilterEnabled: true };
    case 'web_filter_off': return { webFilterEnabled: false };
    default: return undefined;
  }
}

// A command sent to an unreachable phone doesn't make it reachable, so
// 'offline' is never optimistically overwritten.
function applyDevicePatch(device: ChildDevice, patch: Partial<ChildDevice>): ChildDevice {
  return {
    ...device,
    ...patch,
    status: device.status === 'offline' ? 'offline' : patch.status ?? device.status,
  };
}

// appUsage currently has no callers anywhere in the app (reporting-only,
// dead today per the comment at addAppUsage below), but cap it defensively
// in case it gets wired up — same convention as the other unbounded stores.
const MAX_APP_USAGE = 1000;

// Screens create entries with their own locally-generated `id` (e.g.
// `geo-${Date.now()}`) and, in a few places (ScreenTimeScreen's
// `ensureRule()`), immediately chain an update against that same id in the
// same synchronous tick — before the backend create request could possibly
// have resolved. Each in-flight create's real server id is tracked here, and
// the local->server mapping is kept after it resolves: screens may still hold
// the local id after the row has been switched to the server id. Rows loaded
// via hydrate() already carry their real server id, so resolution for them is
// a same-value no-op.
function createPendingIdTracker() {
  const pending = new Map<string, Promise<string>>();
  const resolved = new Map<string, string>();
  return {
    track(localId: string, serverIdPromise: Promise<string>) {
      pending.set(localId, serverIdPromise);
      serverIdPromise
        .then((serverId) => { resolved.set(localId, serverId); })
        // A failed create is already handled where it was made.
        .catch(() => {})
        .finally(() => {
          if (pending.get(localId) === serverIdPromise) pending.delete(localId);
        });
    },
    // The id the row carries right now.
    current(id: string): string {
      return resolved.get(id) ?? id;
    },
    async resolve(localId: string): Promise<string> {
      const p = pending.get(localId);
      if (!p) return resolved.get(localId) ?? localId;
      try {
        return await p;
      } catch {
        return localId;
      }
    },
  };
}

const deviceIds = createPendingIdTracker();
const geofenceIds = createPendingIdTracker();
const screenTimeIds = createPendingIdTracker();
const sosIds = createPendingIdTracker();
const approvalIds = createPendingIdTracker();

interface GuardianStore {
  devices: ChildDevice[];
  geofenceZones: GeofenceZone[];
  screenTimeRules: ScreenTimeRule[];
  appUsage: AppUsageEntry[];
  sosAlerts: SOSAlert[];
  approvalRequests: ParentApprovalRequest[];
  pendingCommands: GuardianCommand[];

  // This physical device's own identity once it has registered itself as a
  // child device (set by registerThisDevice(), persisted). Null on a
  // parent's device, or on a child device that hasn't registered yet.
  thisDeviceId: string | null;
  myPairingCode: string | null;

  isHydrating: boolean;
  // Set when the devices fetch inside hydrate() fails — the UI otherwise has
  // no way to distinguish "the child device really is offline" from "the
  // parent app just can't reach the server," and those look identical
  // (frozen, stale-looking data) without this.
  devicesFetchError: string | null;
  hydrate: () => Promise<void>;

  // Device CRUD
  addDevice: (device: ChildDevice) => void;
  updateDevice: (id: string, updates: Partial<ChildDevice>) => void;
  removeDevice: (id: string) => void;
  updateDeviceStatus: (deviceId: string, partial: Partial<ChildDevice>) => void;
  refreshDevices: () => Promise<void>;

  // Pairing
  registerThisDevice: (input: { deviceName: string; platform: 'ios' | 'android'; memberId: string }) => Promise<string>;
  generateChildPairingCode: (input: { deviceName: string; platform: 'ios' | 'android'; memberId: string }) => Promise<{ pairingCode: string; deviceId: string }>;
  pairWithCode: (pairingCode: string) => Promise<string>;

  // COPPA consent — gates generateChildPairingCode's underlying register
  // call server-side too (see POST /guardian/devices/register); these are
  // the client-side calls into that same check/grant flow.
  checkGuardianConsent: (memberId: string) => Promise<boolean>;
  grantGuardianConsent: (memberId: string) => Promise<void>;
  // Revoking consent cascades server-side to unpair the device and purge
  // everything collected for it (see GuardianDataPrivacyScreen) — mirrors
  // that locally so the removed device doesn't linger in the store.
  revokeGuardianConsentAndUnpair: (memberId: string) => Promise<void>;

  // Geofence CRUD
  addGeofenceZone: (zone: GeofenceZone) => void;
  updateGeofenceZone: (id: string, updates: Partial<GeofenceZone>) => void;
  removeGeofenceZone: (id: string) => void;

  // Screen time CRUD
  addScreenTimeRule: (rule: ScreenTimeRule) => void;
  updateScreenTimeRule: (id: string, updates: Partial<ScreenTimeRule>) => void;
  removeScreenTimeRule: (id: string) => void;

  // App usage
  addAppUsage: (entry: AppUsageEntry) => void;
  clearAppUsageForDevice: (deviceId: string) => void;

  // SOS alerts
  addSOSAlert: (alert: SOSAlert) => void;
  resolveSOSAlert: (id: string, resolvedBy: string) => void;
  deleteSOSAlert: (id: string) => void;
  clearResolvedSOSAlerts: () => void;

  // Approval requests
  addApprovalRequest: (request: ParentApprovalRequest) => void;
  respondToApproval: (id: string, status: 'approved' | 'denied', respondedBy: string, extraMinutes?: number) => void;

  // Commands
  // Resolves true once the server has accepted the command.
  sendCommand: (deviceId: string, type: GuardianCommand['type'], payload?: Record<string, unknown>) => Promise<boolean>;
  markCommandExecuted: (id: string) => void;
  markCommandFailed: (id: string) => void;
  setPendingCommands: (deviceId: string, commands: GuardianCommand[]) => void;
}

export const useGuardianStore = create<GuardianStore>()(
  persist(
    (set) => ({
      devices: [],
      geofenceZones: [],
      screenTimeRules: [],
      appUsage: [],
      sosAlerts: [],
      approvalRequests: [],
      pendingCommands: [],
      thisDeviceId: null,
      myPairingCode: null,
      isHydrating: false,
      devicesFetchError: null,

      hydrate: async () => {
        set({ isHydrating: true });
        const [devicesRes, geofencesRes, screenTimeRes, sosRes, approvalsRes] = await Promise.allSettled([
          guardianService.fetchDevices(),
          guardianService.fetchGeofences(),
          guardianService.fetchScreenTimeRules(),
          guardianService.fetchSOSAlerts(),
          guardianService.fetchApprovals(),
        ]);

        // Promise.allSettled means a rejected fetch here previously fell
        // through completely silently — the UI just kept showing whatever was
        // cached from the last successful hydrate(), forever, with nothing
        // anywhere hinting that this poll is actually failing. That's
        // indistinguishable from "the child device stopped syncing" from the
        // parent's perspective, which is exactly the bug this was masking.
        for (const [name, res] of [
          ['devices', devicesRes], ['geofences', geofencesRes], ['screenTimeRules', screenTimeRes],
          ['sosAlerts', sosRes], ['approvals', approvalsRes],
        ] as const) {
          if (res.status === 'rejected') {
            captureError(res.reason instanceof Error ? res.reason : new Error(String(res.reason)), { context: 'useGuardianStore.hydrate', resource: name });
          }
        }

        const newDevices = devicesRes.status === 'fulfilled' ? devicesRes.value.devices : null;

        // Fetch today's app usage for every paired device
        let mergedUsage: AppUsageEntry[] = [];
        if (newDevices && newDevices.length > 0) {
          const today = new Date().toISOString().split('T')[0];
          const usageResults = await Promise.allSettled(
            newDevices.map((d) => guardianService.fetchAppUsage(d.id, today)),
          );
          mergedUsage = usageResults.flatMap((r) =>
            r.status === 'fulfilled' ? r.value.usage : [],
          );
        }

        set((s) => {
          // Don't let a stale server status overwrite an optimistic lock/unlock
          // that hasn't been executed by the child yet. A pending lock/unlock
          // command means we intentionally changed the status locally; keeping
          // the server value would flip the button back immediately.
          //
          // Bounded to PENDING_MASK_MAX_AGE_MS: a command still unresolved
          // after that long (e.g. the app picker waiting on the child's
          // phone, or a poll suspended while this app was backgrounded) must
          // not keep masking the server's state.
          const PENDING_MASK_MAX_AGE_MS = 90_000;
          const now = Date.now();
          const pendingByDevice = new Map<string, Partial<ChildDevice>>();
          for (const cmd of s.pendingCommands) {
            if (cmd.status === 'pending' && now - new Date(cmd.sentAt).getTime() < PENDING_MASK_MAX_AGE_MS) {
              const patch = optimisticDevicePatch(cmd.type);
              if (patch) pendingByDevice.set(cmd.deviceId, { ...pendingByDevice.get(cmd.deviceId), ...patch });
            }
          }

          const mergedDevices = newDevices
            ? newDevices.map((d) => {
                const patch = pendingByDevice.get(d.id);
                return patch ? applyDevicePatch(d, patch) : d;
              })
            : s.devices;

          return {
            devices: mergedDevices,
            geofenceZones: geofencesRes.status === 'fulfilled' ? geofencesRes.value.zones : s.geofenceZones,
            screenTimeRules: screenTimeRes.status === 'fulfilled' ? screenTimeRes.value.rules : s.screenTimeRules,
            sosAlerts: sosRes.status === 'fulfilled' ? sosRes.value.alerts : s.sosAlerts,
            approvalRequests: approvalsRes.status === 'fulfilled' ? approvalsRes.value.approvals : s.approvalRequests,
            appUsage: mergedUsage.length > 0 ? mergedUsage : s.appUsage,
            isHydrating: false,
            devicesFetchError: devicesRes.status === 'rejected'
              ? (devicesRes.reason instanceof Error ? devicesRes.reason.message : String(devicesRes.reason))
              : null,
          };
        });
      },

      // Device CRUD (local-only helpers used by the command-polling hook to
      // reflect status locally; source of truth is still hydrate()/the
      // backend for anything cross-device)
      addDevice: (device) => set((s) => ({ devices: [...s.devices, device] })),

      updateDevice: (id, updates) => set((s) => ({
        devices: s.devices.map((d) => (d.id === id ? { ...d, ...updates } : d)),
      })),

      removeDevice: (id) => {
        set((s) => ({ devices: s.devices.filter((d) => d.id !== id) }));
        (async () => {
          try {
            const serverId = await deviceIds.resolve(id);
            await guardianService.removeDevice(serverId);
          } catch {
            // best-effort
          }
        })();
      },

      updateDeviceStatus: (deviceId, partial) => set((s) => ({
        devices: s.devices.map((d) => (d.id === deviceId ? { ...d, ...partial } : d)),
      })),

      refreshDevices: async () => {
        const { devices } = await guardianService.fetchDevices();
        set({ devices });
      },

      // Pairing
      registerThisDevice: async ({ deviceName, platform, memberId }) => {
        const { device, pairingCode } = await guardianService.registerDevice({ deviceName, platform, memberId });
        set((s) => ({
          devices: [...s.devices, device],
          thisDeviceId: device.id,
          myPairingCode: pairingCode,
        }));
        return pairingCode;
      },

      // Called from a PARENT's device (PairChildDeviceScreen) to generate a
      // code for a child's separate Family Guardian device (family-guardian-
      // child) to redeem. Deliberately does NOT set thisDeviceId/myPairingCode
      // — unlike registerThisDevice, the parent's own phone is never becoming
      // the child device being created here. Setting those would make
      // useGuardianCommandPolling (gated only on thisDeviceId being non-null)
      // start heartbeating the parent's phone as if it WERE the new child
      // device, flipping it to "online" before the child ever enters the code.
      generateChildPairingCode: async ({ deviceName, platform, memberId }) => {
        const { device, pairingCode } = await guardianService.registerDevice({ deviceName, platform, memberId });
        set((s) => ({ devices: [...s.devices, device] }));
        return { pairingCode, deviceId: device.id };
      },

      checkGuardianConsent: async (memberId) => {
        const { hasConsent } = await guardianService.getConsentStatus(memberId);
        return hasConsent;
      },

      grantGuardianConsent: async (memberId) => {
        await guardianService.grantConsent(memberId);
      },

      revokeGuardianConsentAndUnpair: async (memberId) => {
        await guardianService.revokeConsent(memberId);
        set((s) => ({ devices: s.devices.filter((d) => d.memberId !== memberId) }));
      },

      pairWithCode: async (pairingCode) => {
        const result = await guardianService.pairDevice(pairingCode);
        // Reload the full device list from the server so the newly-paired
        // device appears with all its fields (name, status, etc.)
        const { devices } = await guardianService.fetchDevices();
        set({ devices });
        return result.deviceId;
      },

      // Geofence CRUD
      addGeofenceZone: (zone) => {
        set((s) => ({ geofenceZones: [...s.geofenceZones, zone] }));

        const createPromise = guardianService
          .createGeofence({
            name: zone.name,
            lat: zone.lat,
            lng: zone.lng,
            radius: zone.radius,
            action: zone.action,
            icon: zone.icon,
            color: zone.color,
            linkedMembers: zone.linkedMembers,
          })
          .then((res) => {
            // Keep the local fields (they may hold edits made while the create
            // was in flight) but switch the row to the server's id.
            set((s) => ({
              geofenceZones: s.geofenceZones.map((z) => (z.id === zone.id ? { ...res.zone, ...z, id: res.zone.id } : z)),
            }));
            return res.zone.id;
          })
          .catch((err) => {
            set((s) => ({ geofenceZones: s.geofenceZones.filter((z) => z.id !== zone.id) }));
            throw err;
          });

        geofenceIds.track(zone.id, createPromise);
      },

      updateGeofenceZone: (id, updates) => {
        set((s) => ({
          geofenceZones: s.geofenceZones.map((z) => (z.id === geofenceIds.current(id) ? { ...z, ...updates } : z)),
        }));
        (async () => {
          try {
            const serverId = await geofenceIds.resolve(id);
            await guardianService.updateGeofence(serverId, updates);
          } catch {
            // best-effort; optimistic local state already reflects the edit
          }
        })();
      },

      removeGeofenceZone: (id) => {
        set((s) => ({ geofenceZones: s.geofenceZones.filter((z) => z.id !== geofenceIds.current(id)) }));
        (async () => {
          try {
            const serverId = await geofenceIds.resolve(id);
            await guardianService.deleteGeofence(serverId);
          } catch {
            // best-effort
          }
        })();
      },

      // Screen time CRUD
      addScreenTimeRule: (rule) => {
        set((s) => ({ screenTimeRules: [...s.screenTimeRules, rule] }));

        const createPromise = guardianService
          .createScreenTimeRule({
            memberId: rule.memberId,
            label: rule.label,
            dailyLimitMinutes: rule.dailyLimitMinutes,
            blockedApps: rule.blockedApps,
            allowedApps: rule.allowedApps,
            scheduledDowntime: rule.scheduledDowntime,
            isActive: rule.isActive,
          })
          .then((res) => {
            set((s) => ({
              screenTimeRules: s.screenTimeRules.map((r) => (r.id === rule.id ? { ...res.rule, ...r, id: res.rule.id } : r)),
            }));
            return res.rule.id;
          })
          .catch((err) => {
            set((s) => ({ screenTimeRules: s.screenTimeRules.filter((r) => r.id !== rule.id) }));
            // Previously silent — the create failing wiped the whole rule
            // (including any dailyLimitMinutes/downtime/blockedApps update
            // layered on in the same tap, since updateScreenTimeRule fires
            // synchronously right after ensureRule()) with zero indication
            // anything went wrong. The user just saw their change flash and
            // revert. Surface it so the real cause is diagnosable.
            captureError(err instanceof Error ? err : new Error(String(err)), { memberId: rule.memberId, status: err?.status, body: err?.body, context: 'addScreenTimeRule' });
            Alert.alert('Could not save', `Screen time settings weren't saved.\n\n${err?.status ? `Error ${err.status}` : (err?.message ?? 'Check your connection and try again.')}`);
            throw err;
          });

        screenTimeIds.track(rule.id, createPromise);
      },

      updateScreenTimeRule: (id, updates) => {
        set((s) => ({
          screenTimeRules: s.screenTimeRules.map((r) => (r.id === screenTimeIds.current(id) ? { ...r, ...updates } : r)),
        }));
        (async () => {
          try {
            const serverId = await screenTimeIds.resolve(id);
            await guardianService.updateScreenTimeRule(serverId, updates);
          } catch {
            // best-effort
          }
        })();
      },

      removeScreenTimeRule: (id) => {
        set((s) => ({ screenTimeRules: s.screenTimeRules.filter((r) => r.id !== screenTimeIds.current(id)) }));
        (async () => {
          try {
            const serverId = await screenTimeIds.resolve(id);
            await guardianService.deleteScreenTimeRule(serverId);
          } catch {
            // best-effort
          }
        })();
      },

      // App usage — reporting-only, not reconciled back into local state
      // beyond the optimistic add (screens read historical usage via
      // hydrate-adjacent fetches, not this local cache, for cross-device data)
      addAppUsage: (entry) => {
        set((s) => ({ appUsage: [...s.appUsage, entry].slice(-MAX_APP_USAGE) }));
        guardianService
          .submitAppUsage(entry.deviceId, [
            { appName: entry.appName, packageName: entry.packageName, usageMinutes: entry.usageMinutes, date: entry.date },
          ])
          .catch(() => {});
      },

      clearAppUsageForDevice: (deviceId) => set((s) => ({
        appUsage: s.appUsage.filter((e) => e.deviceId !== deviceId),
      })),

      // SOS alerts
      addSOSAlert: (alert) => {
        set((s) => ({ sosAlerts: [...s.sosAlerts, alert] }));

        const createPromise = guardianService
          .createSOSAlert({
            deviceId: alert.deviceId,
            memberId: alert.memberId,
            lat: alert.lat ?? undefined,
            lng: alert.lng ?? undefined,
            address: alert.address ?? undefined,
            message: alert.message ?? undefined,
          })
          .then((res) => {
            set((s) => ({
              sosAlerts: s.sosAlerts.map((a) => (a.id === alert.id ? { ...res.alert, id: a.id } : a)),
            }));
            return res.alert.id;
          })
          .catch((err) => {
            set((s) => ({ sosAlerts: s.sosAlerts.filter((a) => a.id !== alert.id) }));
            throw err;
          });

        sosIds.track(alert.id, createPromise);
      },

      resolveSOSAlert: (id, resolvedBy) => {
        set((s) => ({
          sosAlerts: s.sosAlerts.map((a) =>
            a.id === id
              ? { ...a, isResolved: true, resolvedAt: new Date().toISOString(), resolvedBy }
              : a
          ),
        }));
        (async () => {
          try {
            const serverId = await sosIds.resolve(id);
            await guardianService.resolveSOSAlert(serverId, resolvedBy);
          } catch {
            // best-effort
          }
        })();
      },

      deleteSOSAlert: (id) => {
        set((s) => ({ sosAlerts: s.sosAlerts.filter((a) => a.id !== id) }));
        (async () => {
          try { await guardianService.deleteSOSAlert(id); } catch { /* best-effort */ }
        })();
      },

      clearResolvedSOSAlerts: () => {
        set((s) => ({ sosAlerts: s.sosAlerts.filter((a) => !a.isResolved) }));
        (async () => {
          try { await guardianService.clearResolvedSOSAlerts(); } catch { /* best-effort */ }
        })();
      },

      // Approval requests
      addApprovalRequest: (request) => {
        set((s) => ({ approvalRequests: [...s.approvalRequests, request] }));

        const createPromise = guardianService
          .createApprovalRequest({
            memberId: request.memberId,
            type: request.type as guardianService.ApprovalType,
            title: request.title,
            description: request.description,
          })
          .then((res) => {
            set((s) => ({
              approvalRequests: s.approvalRequests.map((r) => (r.id === request.id ? { ...res.approval, id: r.id } : r)),
            }));
            return res.approval.id;
          })
          .catch((err) => {
            set((s) => ({ approvalRequests: s.approvalRequests.filter((r) => r.id !== request.id) }));
            throw err;
          });

        approvalIds.track(request.id, createPromise);
      },

      respondToApproval: (id, status, respondedBy, extraMinutes) => {
        set((s) => ({
          approvalRequests: s.approvalRequests.map((r) =>
            r.id === id
              ? { ...r, status, respondedAt: new Date().toISOString(), respondedBy }
              : r
          ),
        }));
        (async () => {
          try {
            const serverId = await approvalIds.resolve(id);
            await guardianService.respondToApproval(serverId, status, respondedBy, extraMinutes);
          } catch {
            // best-effort
          }
        })();
      },

      // Commands
      sendCommand: (deviceId, type, payload) => {
        const optimistic: GuardianCommand = {
          id: `cmd-${Date.now()}`,
          familyId: '',
          deviceId,
          type,
          payload,
          sentAt: new Date().toISOString(),
          status: 'pending',
        };
        set((s) => ({ pendingCommands: trimPendingCommands([...s.pendingCommands, optimistic]) }));

        // Snapshot the pre-optimistic values so we can roll back if the request
        // fails. Must be read BEFORE the optimistic set() below.
        const previous = useGuardianStore.getState().devices.find((d) => d.id === deviceId);

        // Immediately update the device locally so buttons update without
        // waiting for the next hydrate or child confirmation.
        const patch = optimisticDevicePatch(type);
        if (patch) {
          set((s) => ({
            devices: s.devices.map((d) => (d.id === deviceId ? applyDevicePatch(d, patch) : d)),
          }));
        }

        return (async () => {
          try {
            const serverDeviceId = await deviceIds.resolve(deviceId);
            const { command, deviceOffline } = await guardianService.sendCommand(serverDeviceId, type as guardianService.GuardianCommandType, payload);
            set((s) => ({
              pendingCommands: s.pendingCommands.map((c) => (c.id === optimistic.id ? { ...command, id: c.id } : c)),
            }));
            // The command is queued server-side either way (48h TTL) and will
            // reach the device on its next poll/push-wake, but the guardian
            // should know delivery may be delayed rather than assume it landed
            // instantly like a normal online command.
            if (deviceOffline) {
              Alert.alert(
                'Device Not Reachable Right Now',
                'This command has been queued and will apply as soon as the device reconnects.',
                [{ text: 'OK' }],
              );
            }
            // useGuardianCommandPolling.ts only reconciles pendingCommands
            // when THIS device is itself registered as a child
            // (thisDeviceId set) — never true on the guardian's own phone.
            // Without this, a command sent from here just sits at
            // status:'pending' forever in the UI even after the child
            // device executes it, with no way to tell "still pending" from
            // "will never happen" apart from the device's own status
            // eventually refreshing on its own poll cadence.
            pollCommandResolution(command.id, optimistic.id, !!deviceOffline);
            return true;
          } catch (err: any) {
            // Roll back the optimistic values
            if (patch && previous) {
              const rollback = Object.fromEntries(
                Object.keys(patch).map((key) => [key, previous[key as keyof ChildDevice]]),
              ) as Partial<ChildDevice>;
              set((s) => ({
                devices: s.devices.map((d) => (d.id === deviceId ? { ...d, ...rollback } : d)),
              }));
            }
            set((s) => ({
              pendingCommands: s.pendingCommands.map((c) => (c.id === optimistic.id ? { ...c, status: 'failed' } : c)),
            }));

            // Surface a meaningful error to the guardian
            const isOffline =
              typeof err?.message === 'string' && err.message.includes('409');
            if (isOffline) {
              // Mark device offline locally right away — don't wait for next poll
              set((s) => ({
                devices: s.devices.map((d) =>
                  d.id === deviceId ? { ...d, status: 'offline' as const } : d,
                ),
              }));
              Alert.alert(
                'Device Offline',
                'This device is not reachable. The child app may have been uninstalled or the device is off.\n\nUse "Reconnect Device" to pair again.',
                [{ text: 'OK' }],
              );
            } else {
              // Any other failure (network error, auth, 5xx) previously failed
              // completely silently — the button just did nothing with zero
              // feedback, indistinguishable from the command actually working
              // but not reaching the child. Always tell the guardian something
              // went wrong instead of only handling the one 409 case.
              captureError(err instanceof Error ? err : new Error(String(err?.message ?? err)), { deviceId, type, context: 'sendCommand' });
              Alert.alert(
                'Command Not Sent',
                `Could not send "${type}" to the device.\n\n${err?.message ?? 'Check your connection and try again.'}`,
                [{ text: 'OK' }],
              );
            }
            // The request may have reached the server even though the response
            // didn't reach us, so trust the server over the rollback if we can.
            await resyncDevices();
            return false;
          }
        })();
      },

      markCommandExecuted: (id) => set((s) => ({
        pendingCommands: s.pendingCommands.map((c) =>
          c.id === id ? { ...c, status: 'executed', executedAt: new Date().toISOString() } : c
        ),
      })),

      markCommandFailed: (id) => set((s) => ({
        pendingCommands: s.pendingCommands.map((c) =>
          c.id === id ? { ...c, status: 'failed' } : c
        ),
      })),

      setPendingCommands: (deviceId, commands) => set((s) => ({
        pendingCommands: trimPendingCommands([
          ...s.pendingCommands.filter((c) => c.deviceId !== deviceId || c.status !== 'pending'),
          ...commands,
        ]),
      })),
    }),
    {
      name: 'guardian-store',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (s) => ({
        devices: s.devices,
        geofenceZones: s.geofenceZones,
        screenTimeRules: s.screenTimeRules,
        appUsage: s.appUsage,
        sosAlerts: s.sosAlerts,
        approvalRequests: s.approvalRequests,
        thisDeviceId: s.thisDeviceId,
        myPairingCode: s.myPairingCode,
      }),
    }
  )
);
