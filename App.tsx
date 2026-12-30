if (__DEV__) {
  require("./ReactotronConfig");
}
import { initSentry } from './src/config/sentry';
initSentry();
import './src/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { AppNavigator } from './src/navigation/AppNavigator';
import { KeyboardSafeView } from './src/components/common/KeyboardSafeView';
import { ThemeProvider } from './src/theme/ThemeContext';
import { startNetworkSync, stopNetworkSync } from './src/sync/networkSync';
import { useAppStore } from './src/store/useAppStore';
import { useAuthStore } from './src/store/useAuthStore';
import { apiRequest, refreshAccessToken } from './src/api/client';
import { useJoinRequestsStore } from './src/store/useJoinRequestsStore';
import { configurePurchases } from './src/services/purchaseService';
import { useGuardianCommandPolling } from './src/hooks/useGuardianCommandPolling';
import { useNotificationTriggers } from './src/hooks/useNotificationTriggers';
import { usePushRegistration } from './src/hooks/usePushRegistration';
import { notificationData } from './src/utils/notificationData';
import { useAutomationEngine } from './src/hooks/useAutomationEngine';
import { useAppStateInterval } from './src/hooks/useAppStateInterval';
import { useBiometricLock } from './src/hooks/useBiometricLock';
import { usePlaidStore } from './src/store/usePlaidStore';
import { useFeatureFlagStore } from './src/store/useFeatureFlagStore';
import { syncWidgetData } from './src/services/widgetSync';
import { BiometricLockScreen } from './src/components/common/BiometricLockScreen';
import { ErrorBoundary } from './src/components/common/ErrorBoundary';
import { i18n } from './src/i18n';
import { SOSAlarmOverlay } from './src/components/guardian/SOSAlarmOverlay';
import { MessageBanner, type MessageBannerData } from './src/components/guardian/MessageBanner';
import { useGuardianStore } from './src/store/useGuardianStore';
import { useFamilyStore } from './src/store/useFamilyStore';
import { Alert, AppState, Linking, Platform } from 'react-native';
import { inviteCodeFromUrl, useInviteStore } from './src/store/useInviteStore';
import { useNotificationsStore, type NotificationType } from './src/store/useNotificationsStore';
import { navigateArgs, targetForData, type NotificationTarget } from './src/utils/notificationRoutes';
import { useScheduledReminders } from './src/hooks/useScheduledReminders';
import { NavigationContainerRef } from '@react-navigation/native';
import { getMessaging, onMessage } from '@react-native-firebase/messaging';

// Create all Android notification channels at startup so pushes are never silently dropped.
if (Platform.OS === 'android') {
  Notifications.setNotificationChannelAsync('default', {
    name: 'General Notifications',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    sound: 'default',
  }).catch(() => {});
  Notifications.setNotificationChannelAsync('guardian_messages', {
    name: 'Child Messages',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    sound: 'default',
  }).catch(() => {});
  Notifications.setNotificationChannelAsync('sos_alarm', {
    name: 'SOS Emergency Alerts',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 500, 200, 500, 200, 500],
    enableLights: true,
    lightColor: '#FF0000',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: true,
    sound: 'default',
  }).catch(() => {});
}

// Play sound + show heads-up alert for ALL notifications when app is foregrounded.
// SOS notifications need to be heard even when the guardian is actively using the app.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notificationData(notification);
    const isSOS = data?.type === 'sos';
    const isMessage = data?.type === 'message';
    console.log('[Push] received foreground notification type:', data?.type, 'title:', notification.request.content.title);
    return {
      // A message already has the in-app banner; the system one on top of it
      // showed every message twice. Everything else shows the system banner.
      shouldShowBanner: !isMessage,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    };
  },
});

// Which pushes are kept in the in-app notification list, and under what heading.
const LIST_TYPES: Record<string, NotificationType> = {
  sos: 'emergency', family_sos: 'emergency', tamper_alert: 'emergency', low_battery: 'emergency',
  approval_request: 'family', geofence: 'family', device_status_changed: 'family', child_notification: 'family',
  chore_completed: 'task', task_assigned: 'task', task_submitted: 'task',
  assignment_completed: 'school', homework_assigned: 'school', chore_assigned: 'task',
  reward_redeemed: 'achievement',
  join_request: 'family',
  event_added: 'family', board_post: 'family',
  connect_request: 'family', connect_accepted: 'family', chat_reply: 'family',
};

interface SubscriptionMeResponse {
  subscriptionTier: 'free' | 'premium' | 'family_pro';
  subscriptionSource: string | null;
  subscriptionRenewsAt: string | null;
  subscriptionUpdatedAt: string | null;
}

function AppInner() {
  const language = useAppStore((s) => s.settings.language);
  const familyId = useAuthStore((s) => s.familyId);

  // SOS alarm overlay state — shown whenever an SOS push arrives (foreground or tapped from background)
  const [sosAlarm, setSosAlarm] = useState<{ childName: string; message?: string; address?: string } | null>(null);
  const [messageBanner, setMessageBanner] = useState<MessageBannerData | null>(null);
  const navigationRef = useRef<NavigationContainerRef<any>>(null);

  const shownSosIds = useRef<Set<string>>(new Set());
  const processedNotifIds = useRef<Set<string>>(new Set());
  const sosAlerts = useGuardianStore((s) => s.sosAlerts);
  const familyMembers = useFamilyStore((s) => s.members);
  const guardianDevices = useGuardianStore((s) => s.devices);

  // An invite link fills in the code at sign-up.
  useEffect(() => {
    const take = (url: string | null) => {
      const code = inviteCodeFromUrl(url);
      if (code) useInviteStore.setState({ code });
    };
    Linking.getInitialURL().then(take).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => take(url));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (language && i18n.language !== language) {
      i18n.changeLanguage(language);
    }
  }, [language]);

  // Waits for the signed-in screens: a tap that started the app arrives first.
  function openTarget(target: NotificationTarget) {
    let attempts = 0;
    const tryNavigate = () => {
      const nav = navigationRef.current;
      if (nav?.isReady() && nav.getRootState()?.routeNames.includes('Main')) {
        const [screen, params] = navigateArgs(target);
        nav.navigate('Main', { screen, params });
      } else if (++attempts < 50) {
        setTimeout(tryNavigate, 300);
      }
    };
    setTimeout(tryNavigate, 300);
  }

  function showSosAlarm(data: Record<string, unknown>) {
    setSosAlarm({
      childName: (data.childName as string) || (data.senderName as string) || 'Your child',
      message: (data.message as string) || undefined,
      address: (data.address as string) || undefined,
    });
  }

  function handleTap(response: Notifications.NotificationResponse) {
    const data = notificationData(response.notification);
    const title = response.notification.request.content.title ?? '';
    const body = response.notification.request.content.body ?? '';
    console.log('[Push] tapped type=', data?.type);
    addPushNotification(data, title, body, response.notification.request.identifier);
    if (data?.type === 'sos' || data?.type === 'family_sos') showSosAlarm(data);
    const target = targetForData(data);
    if (target) openTarget(target);

    // If this is a child device, forward the tapped notification to the API
    // as a backup in case the background handler couldn't reach the server.
    const thisDeviceId = useGuardianStore.getState().thisDeviceId;
    if (thisDeviceId && (title || body)) {
      import('./src/services/guardianService').then(({ postChildNotification }) => {
        postChildNotification(thisDeviceId, {
          packageName: 'com.familycommandcenter.app',
          title,
          text: body,
          receivedAt: Date.now(),
        }).catch(() => {});
      });
    }
  }

  // A push that arrived while the app is open.
  function handleArrival(data: Record<string, unknown> | undefined, title: string, body: string, id: string) {
    addPushNotification(data, title, body, id);
    if (data?.type === 'sos' || data?.type === 'family_sos') showSosAlarm(data);
    if (data?.type === 'message') showMessageBanner(data);
    if (data?.type === 'tamper_alert') {
      const device = useGuardianStore.getState().devices.find((d) => d.id === data.deviceId);
      Alert.alert('⚠️ Parental Controls Disabled', `${device?.deviceName ?? "Child's device"} turned off monitoring. Open the Family Guardian app to re-enable it.`, [{ text: 'OK' }]);
      useGuardianStore.getState().hydrate();
    }
  }

  // In-app banner for a message that arrives while the app is open. Not shown
  // when that child's chat is already on screen.
  function showMessageBanner(data: Record<string, unknown>) {
    const deviceId = (data.deviceId as string | undefined) ?? '';
    const route = navigationRef.current?.isReady() ? navigationRef.current.getCurrentRoute() : undefined;
    const openDeviceId = (route?.params as { deviceId?: string } | undefined)?.deviceId;
    if (route?.name === 'GuardianChat' && openDeviceId === deviceId) return;
    const device = useGuardianStore.getState().devices.find((d) => d.id === deviceId);
    setMessageBanner({
      deviceId,
      deviceName: device?.deviceName ?? 'Child',
      content: (data.content as string | undefined) ?? 'New message',
    });
  }

  // Add a push notification to the in-app badge store (silent — FCM already showed the banner)
  const addPushNotification = useRef((
    data: Record<string, unknown> | undefined,
    title: string,
    body: string,
    notifId: string,
  ) => {
    console.log('[Badge] addPushNotification called type=', data?.type, 'id=', notifId);
    if (!data) { console.log('[Badge] skipped: no data'); return; }
    // On iPhone one message can reach both listeners under two different
    // notification ids, so messages are matched on the server's message id.
    const key = data.messageId ? `message-${data.messageId}` : notifId;
    if (processedNotifIds.current.has(key)) { console.log('[Badge] skipped: duplicate id'); return; }
    processedNotifIds.current.add(key);

    if (data.type === 'message') {
      const deviceId = data.deviceId as string | undefined;
      const content = data.content as string | undefined;
      const role = data.role as string | undefined;
      // Try to resolve device name for parent users; silently continue if child user
      // doesn't have permission to list devices.
      useGuardianStore.getState().hydrate().catch(() => {}).then(() => {
        const device = useGuardianStore.getState().devices.find((d) => d.id === deviceId);
        const senderLabel = role === 'parent' ? 'Parent' : (device?.deviceName ?? 'Child');
        console.log('[Badge] adding message notification sender=', senderLabel);
        useNotificationsStore.getState().addNotification({
          type: 'family',
          title: title || `💬 Message from ${senderLabel}`,
          body: content || body || 'New message',
          isRead: false,
          action: { label: 'Open Chat', route: 'GuardianChat', params: deviceId ? { deviceId } : undefined },
        }, true);
        console.log('[Badge] notification added, store count=', useNotificationsStore.getState().notifications.length);
      });
    }
    const listType = LIST_TYPES[data.type as string];
    if (!listType) return;
    // The periodic scanner lists these too; only one of the two should.
    const scanKey = data.type === 'sos' && data.alertId ? `sos-${data.alertId}`
      : data.type === 'approval_request' && data.approvalId ? `approval-${data.approvalId}`
      : data.type === 'board_post' && data.postId ? `board-post-${data.postId}`
      : data.type === 'connect_request' && data.requestId ? `connect-request-${data.requestId}`
      : null;
    const store = useNotificationsStore.getState();
    if (scanKey) {
      if (store.hasBeenNotified(scanKey)) return;
      store.markNotified(scanKey);
    }
    const target = targetForData(data);
    store.addNotification({
      type: listType,
      title: title || 'Family Command Center',
      body,
      isRead: false,
      ...(target && 'tab' in target
        ? { action: { label: 'View', route: target.screen ?? target.tab, params: target.params } }
        : target ? { action: { label: 'View', route: target.stack } } : {}),
    }, true);
  }).current;

  // FOREGROUND: on Android, @react-native-firebase/messaging intercepts FCM before
  // expo-notifications can fire addNotificationReceivedListener. We must use Firebase's
  // own onMessage() handler to catch foreground pushes on Android.
  useEffect(() => {
    let unsubFirebase: (() => void) | null = null;
    try {
      const messaging = getMessaging();
      unsubFirebase = onMessage(messaging, (remoteMessage) => {
        const data = remoteMessage.data as Record<string, unknown> | undefined;
        const title = remoteMessage.notification?.title ?? '';
        const body = remoteMessage.notification?.body ?? '';
        const notifId = remoteMessage.messageId ?? `fb-${Date.now()}`;
        console.log('[Push] Firebase onMessage fired type=', data?.type);
        handleArrival(data, title, body, notifId);
        // Android shows nothing on its own while the app is open, so put up the
        // banner here. Messages and SOS have their own on-screen alert.
        if (Platform.OS === 'android' && title && data?.type !== 'message' && data?.type !== 'sos') {
          Notifications.scheduleNotificationAsync({
            content: { title, body, data: { ...data, localCopy: '1' } },
            trigger: { channelId: data?.type === 'family_sos' ? 'sos_alarm' : 'default' },
          }).catch(() => {});
        }
      });
    } catch (e) {
      console.warn('[Push] Firebase onMessage setup failed:', e);
    }

    // Also keep expo listener as fallback (fires on iOS foregrounded pushes)
    const expoSub = Notifications.addNotificationReceivedListener((notification) => {
      const data = notificationData(notification);
      // Raised by this app, so there is nothing new to record.
      if (data?.localCopy || data?.type === 'local' || String(data?.type).endsWith('_reminder')) return;
      console.log('[Push] expo addNotificationReceivedListener fired type=', data?.type);
      handleArrival(
        data,
        notification.request.content.title ?? '',
        notification.request.content.body ?? '',
        notification.request.identifier,
      );
    });
    return () => {
      unsubFirebase?.();
      expoSub.remove();
    };
  }, []);

  // Every message push sets the app icon badge; opening the app clears it.
  useEffect(() => {
    const clearBadge = () => { Notifications.setBadgeCountAsync(0).catch(() => {}); };
    clearBadge();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') clearBadge();
    });
    return () => sub.remove();
  }, []);

  // BACKGROUND TAP + COLD START: user taps notification
  useEffect(() => {
    // Handle cold-start tap (app was killed when notification arrived)
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) handleTap(response);
    }).catch(() => {});

    // Handle background tap (app was suspended)
    const sub = Notifications.addNotificationResponseReceivedListener(handleTap);
    return () => sub.remove();
  }, []);

  // Polling-based SOS fallback — catches alerts even when FCM push is not delivered.
  // The guardian's hydrate() runs every 10s so sosAlerts stays fresh.
  // We track already-shown alert IDs so we never show the same alarm twice.
  useEffect(() => {
    const TWO_MINUTES = 2 * 60 * 1000;
    const recent = sosAlerts.filter(
      (a) => !a.isResolved && !shownSosIds.current.has(a.id) &&
        Date.now() - new Date(a.createdAt).getTime() < TWO_MINUTES,
    );
    if (recent.length > 0) {
      const latest = recent[recent.length - 1];
      shownSosIds.current.add(latest.id);
      // Resolve child name: try family members first, then device name
      const member = familyMembers.find((m) => m.id === latest.memberId);
      const device = guardianDevices.find((d) => d.id === latest.deviceId);
      const childName = member?.name ?? device?.deviceName ?? 'Your child';
      setSosAlarm({ childName, message: latest.message ?? undefined, address: latest.location?.address ?? undefined });
    }
  }, [sosAlerts, familyMembers, guardianDevices]);

  useEffect(() => {
    startNetworkSync();
    return () => stopNetworkSync();
  }, []);

  useGuardianCommandPolling();
  useNotificationTriggers();
  useScheduledReminders();
  useAutomationEngine();
  usePushRegistration(!!familyId);
  // For a day after asking to join a family, check whether we have been let in.
  // A refused request is never answered, so this must not go on for good.
  const askedAt = useJoinRequestsStore((s) => s.askedAt);
  useAppStateInterval(() => {
    if (askedAt && Date.now() - askedAt < 24 * 60 * 60 * 1000) void refreshAccessToken();
  }, 60_000, !!familyId && !!askedAt);

  // Global device-status poll — runs regardless of which screen is visible.
  // This is the only guardian hydrate() interval (GuardianDashboardScreen used
  // to run its own identical 10s poll, doubling API load while focused — it
  // now just hydrates once on mount and relies on this). Paused entirely while
  // backgrounded instead of continuing to hit the guardian API for a screen
  // nobody can see.
  useAppStateInterval(() => useGuardianStore.getState().hydrate(), 10_000, !!familyId);

  // On launch, verify the shared Plaid connection state and — if it's been
  // more than 6 hours since the last sync — run one in the background so
  // finance screens open with fresh data instead of waiting for the user to
  // pull-to-refresh or connect a bank all over again.
  useEffect(() => {
    if (!familyId) return;
    (async () => {
      await usePlaidStore.getState().checkConnection();
      const { isConnected, lastSyncedAt } = usePlaidStore.getState();
      const STALE_MS = 6 * 60 * 60 * 1000;
      const isStale = !lastSyncedAt || Date.now() - new Date(lastSyncedAt).getTime() > STALE_MS;
      if (isConnected && isStale) {
        void usePlaidStore.getState().triggerSync();
      }
    })();
  }, [familyId]);

  // Keeps finance data fresh across a long foreground session, not just at
  // launch — previously the only Plaid sync trigger besides this cold-start
  // check was a manual "Sync" button on ConnectBankScreen, so numbers could
  // go hours stale while the app stayed open. 15 min is frequent enough that
  // a linked bank's real activity shows up without the user doing anything,
  // while staying well under Plaid's rate limits; paused entirely while
  // backgrounded, same as the guardian poll above.
  useAppStateInterval(() => {
    if (!usePlaidStore.getState().isConnected) return;
    void usePlaidStore.getState().triggerSync();
  }, 15 * 60_000, !!familyId);

  // Fetch feature flags on launch (persisted, so a cold-start render before
  // this resolves still has last-known values instead of everything off).
  useEffect(() => {
    if (!familyId) return;
    void useFeatureFlagStore.getState().fetchFlags();
  }, [familyId]);

  // Keep the iOS home screen widget's App Group snapshot in sync with
  // whatever tasks/events are already live in the store — no separate
  // widget-specific fetch, just a projection of data the app already has.
  const familyName = useFamilyStore((s) => s.family?.name);
  const familyTasks = useFamilyStore((s) => s.tasks);
  const familyEvents = useFamilyStore((s) => s.events);
  useEffect(() => {
    if (!familyId) return;
    syncWidgetData(familyName ?? '', familyTasks, familyEvents);
  }, [familyId, familyName, familyTasks, familyEvents]);
  const { isLocked, authenticate } = useBiometricLock();

  // Configure RevenueCat as soon as (and whenever) the account becomes
  // backend-linked — e.g. right after sign-up/sign-in resolves familyId.
  // Skips silently if familyId is still null (configurePurchases handles that).
  useEffect(() => {
    if (!familyId) return;
    configurePurchases().catch(() => {});
  }, [familyId]);

  // One-shot reconciliation on launch: pulls the backend's view of the
  // subscription (updated via the RevenueCat webhook) and syncs local state
  // if it drifted. The primary sync path is usePurchases' CustomerInfo
  // listener — this is just a fallback in case a webhook landed while the
  // app was closed.
  useEffect(() => {
    if (!familyId) return;
    let cancelled = false;

    (async () => {
      try {
        const res = await apiRequest<SubscriptionMeResponse>('/subscriptions/me');
        if (cancelled) return;
        const localTier = useAppStore.getState().settings.subscriptionTier;
        if (res.subscriptionTier !== localTier) {
          useAppStore.getState().updateSettings({ subscriptionTier: res.subscriptionTier });
        }
        // This backend round-trip is usually faster than RevenueCat's own
        // getCustomerInfo() (usePurchases.ts) — let it unblock SubscriptionGate
        // as soon as either source confirms the real tier, whichever wins.
        useAppStore.getState().setSubscriptionChecked(true);
      } catch {
        // Offline or backend unreachable — keep local state as-is.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [familyId]);

  return (
    <>
      <StatusBar style="auto" />
      <KeyboardSafeView>
        <AppNavigator navigationRef={navigationRef} />
      </KeyboardSafeView>
      {isLocked && <BiometricLockScreen onUnlock={authenticate} />}
      <MessageBanner
        banner={messageBanner}
        onDismiss={() => setMessageBanner(null)}
        onPress={(deviceId) => {
          setMessageBanner(null);
          openTarget({ tab: 'Family', screen: 'GuardianChat', params: { deviceId } });
        }}
      />
      <SOSAlarmOverlay
        visible={!!sosAlarm}
        childName={sosAlarm?.childName ?? ''}
        message={sosAlarm?.message}
        address={sosAlarm?.address}
        onDismiss={() => setSosAlarm(null)}
      />
    </>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ErrorBoundary>
            <AppInner />
          </ErrorBoundary>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
