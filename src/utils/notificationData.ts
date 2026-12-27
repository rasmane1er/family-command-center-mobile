import type { Notification } from 'expo-notifications';

/**
 * The details sent with a notification.
 *
 * On iPhone, expo-notifications only looks for them in a `body` field. A push
 * relayed by Firebase carries them at the top level instead, so fall back to
 * the raw payload, otherwise tapping the notification opens nothing.
 */
export function notificationData(notification: Notification): Record<string, unknown> | undefined {
  const data = notification.request.content.data as Record<string, unknown> | null | undefined;
  if (data?.type) return data;
  const trigger = notification.request.trigger as { payload?: Record<string, unknown> } | null;
  return trigger?.payload?.type ? trigger.payload : data ?? undefined;
}
