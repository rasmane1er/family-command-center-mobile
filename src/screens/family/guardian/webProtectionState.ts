import type { ChildDevice } from '../../../types';

/** Which sentence says what the filter is really doing on the child's phone. */
export function webProtectionState(device: ChildDevice) {
  if (!device.webFilterEnabled) return 'stateOff';
  if (device.webFilterState === 'stopped') return 'stateStopped';
  if (device.webFilterState === 'private_dns') return 'statePrivateDns';
  // "off" means the phone has not started it yet; nothing means an older child app.
  return device.webFilterState === 'off' ? 'stateWaiting' : 'stateActive';
}
