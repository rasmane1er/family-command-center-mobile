import React from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format } from 'date-fns';
import * as Haptics from 'expo-haptics';
import { PlaidLinkButton } from '../../components/finance/PlaidLinkButton';
import { getConnectedItems, disconnectItem } from '../../services/plaidService';
import { usePlaidStore } from '../../store/usePlaidStore';
import { colors } from '../../theme/colors';
import { CollapsibleHeader } from '../../components/common/CollapsibleHeader';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { StatusBar } from 'expo-status-bar';

interface ConnectedItem {
  id: string;
  institutionName: string | null;
  lastSyncedAt: string | null;
  needsReauth?: boolean;
  createdAt: string;
}

export function ConnectBankScreen({ navigation }: any) {
  const { t } = useTranslation('finance');
  const insets = useSafeAreaInsets();
  const [items, setItems] = React.useState<ConnectedItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const isSyncing = usePlaidStore((s) => s.isSyncing);
  const triggerSync = usePlaidStore((s) => s.triggerSync);
  const checkConnection = usePlaidStore((s) => s.checkConnection);

  const loadItems = React.useCallback(async () => {
    try {
      const data = await getConnectedItems();
      setItems(data.items);
    } catch {
      // silently fail if no backend
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadItems();
    checkConnection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadItems]);

  const handleDisconnect = (id: string, name: string | null) => {
    Alert.alert(
      'Disconnect Bank',
      `Remove ${name ?? 'this account'}? Your synced transactions will be kept.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: async () => {
            try {
              await disconnectItem(id);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              loadItems();
            } catch (err: any) {
              Alert.alert('Error', err.message);
            }
          },
        },
      ],
    );
  };

  const handleSync = async () => {
    const result = await triggerSync();
    if (result) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('Synced', `${result.synced} new transactions imported.`);
    } else {
      Alert.alert('Sync Error', 'Could not sync your accounts. Please try again.');
    }
    loadItems();
  };

  const screenHeader = (
    <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Connected Banks</Text>
        {items.length > 0 && (
          <Pressable accessibilityRole="button" onPress={handleSync} disabled={isSyncing} style={styles.syncBtn}>
            {isSyncing
              ? <ActivityIndicator size="small" color={colors.primary} />
              : <Ionicons name="refresh-outline" size={20} color={colors.primary} />
            }
          </Pressable>
        )}
      </View>
  );
  const screenCompact = (
    <LinearGradient
      colors={['#0F2952', '#1E4A8A']}
      start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={{ paddingTop: insets.top, paddingBottom: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
    >
      <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={{ padding: 8, marginRight: 4, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 20 }}>
        <Ionicons name="arrow-back" size={22} color="#fff" />
      </Pressable>
      <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800', letterSpacing: -0.3 }}>Connect Bank</Text>
      <View />
    </LinearGradient>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />


      <CollapsibleHeader fullHeader={screenHeader} compactHeader={screenCompact}>
        {({ onScroll, onScrollEndDrag, onMomentumScrollEnd, scrollEventThrottle, contentPaddingTop }) => (
          <ScrollView contentContainerStyle={[styles.content, { paddingTop: contentPaddingTop }]} onScroll={onScroll} onScrollEndDrag={onScrollEndDrag} onMomentumScrollEnd={onMomentumScrollEnd} scrollEventThrottle={scrollEventThrottle}>
        {/* Info card */}
        <View style={styles.infoCard}>
          <Ionicons name="shield-checkmark" size={24} color="#10B981" />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>Bank-grade security</Text>
            <Text style={styles.infoText}>
              Powered by Plaid. Your bank credentials are entered directly with your bank — we never see them. Read-only access only.
            </Text>
          </View>
        </View>

        {/* Connected accounts */}
        {loading ? (
          <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />
        ) : items.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>CONNECTED ACCOUNTS</Text>
            {items.map((item) => (
              <View key={item.id}>
                <View style={styles.itemCard}>
                  <View style={styles.bankIcon}>
                    <Ionicons name="business" size={20} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bankName}>
                      {item.institutionName ?? 'Bank Account'}
                    </Text>
                    <Text style={styles.bankSynced}>
                      {item.lastSyncedAt
                        ? `Last synced ${format(new Date(item.lastSyncedAt), 'MMM d, h:mm a')}`
                        : 'Never synced'}
                    </Text>
                  </View>
                  <Pressable accessibilityRole="button"
                    accessibilityLabel={`Disconnect ${item.institutionName ?? 'bank account'}`}
                    onPress={() => handleDisconnect(item.id, item.institutionName)}
                    style={styles.disconnectBtn}
                  >
                    <Ionicons name="unlink-outline" size={16} color={colors.danger} />
                  </Pressable>
                </View>
                {item.needsReauth && (
                  <View style={styles.reauth}>
                    <Text style={styles.reauthText}>
                      This bank has stopped updating. Sign in again to resume.
                    </Text>
                    <PlaidLinkButton reconnectItemId={item.id} onSuccess={() => loadItems()} />
                  </View>
                )}
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Ionicons name="business-outline" size={56} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>No banks connected</Text>
            <Text style={styles.emptyText}>
              Connect your bank once and your transactions, balances, and accounts will sync automatically.
            </Text>
          </View>
        )}

        {/* Connect button */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>ADD BANK</Text>
          <PlaidLinkButton
            onSuccess={() => loadItems()}
            style={{ marginTop: 4 }}
          />
          <Text style={styles.plaidNote}>
            Connects via Plaid · 12,000+ supported banks
          </Text>
        </View>

        {/* What we access */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>WHAT WE ACCESS</Text>
          {[
            { icon: 'card-outline', text: 'Account balances' },
            { icon: 'swap-horizontal-outline', text: 'Transaction history' },
            { icon: 'bar-chart-outline', text: 'Spending categories' },
          ].map((row) => (
            <View key={row.text} style={styles.accessRow}>
              <Ionicons name={row.icon as any} size={16} color={colors.primary} />
              <Text style={styles.accessText}>{row.text}</Text>
            </View>
          ))}
          <View style={[styles.accessRow, { marginTop: 8 }]}>
            <Ionicons name="close-circle-outline" size={16} color={colors.danger} />
            <Text style={[styles.accessText, { color: colors.danger }]}>
              We cannot move money or make payments
            </Text>
          </View>
        </View>
          </ScrollView>
        )}
      </CollapsibleHeader>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: '800', color: colors.text, marginLeft: 12 },
  syncBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, paddingBottom: 100, gap: 20 },

  infoCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    backgroundColor: '#ECFDF5',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#6EE7B7',
  },
  infoTitle: { fontSize: 14, fontWeight: '700', color: '#065F46', marginBottom: 4 },
  infoText: { fontSize: 13, color: '#065F46', lineHeight: 20, opacity: 0.8 },

  section: { gap: 10 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },

  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bankIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.primary + '15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bankName: { fontSize: 15, fontWeight: '700', color: colors.text },
  bankSynced: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  reauth: { gap: 8, marginBottom: 10 },
  reauthText: { fontSize: 13, color: colors.danger },
  disconnectBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.danger + '15',
    alignItems: 'center',
    justifyContent: 'center',
  },

  emptyState: { alignItems: 'center', paddingVertical: 32, gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  emptyText: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    paddingHorizontal: 20,
  },

  plaidNote: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: 4 },

  accessRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  accessText: { fontSize: 14, color: colors.text },
});
