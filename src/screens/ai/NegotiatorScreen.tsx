import React, { useState, useRef, useMemo } from 'react';
import { ChatInputBar } from '../../components/ai/ChatInputBar';
import { useVoiceInput } from '../../hooks/useVoiceInput';
import { AIResetMenu } from '../../components/ai/AIResetMenu';
import { View, Text, StyleSheet, ScrollView, Pressable, Alert, ActivityIndicator, Platform } from 'react-native';
import { KeyboardAvoidingView } from '../../components/common/KeyboardAvoidingView';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../theme/colors';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { useAutomationStore } from '../../store/useAutomationStore';
import { useFinanceStore } from '../../store/useFinanceStore';
import { useOperationsStore } from '../../store/useOperationsStore';
import { useFamilyStore } from '../../store/useFamilyStore';
import { useGuardianStore } from '../../store/useGuardianStore';
import { chatWithNegotiator, AIMessage } from '../../services/aiService';
import { useFamilyContextString } from '../../utils/buildFamilyContext';
import { CollapsibleHeader } from '../../components/common/CollapsibleHeader';
import { useTabBarInset } from '../../hooks/useTabBarInset';
import { useTranslation } from 'react-i18next';
import { SubscriptionGate } from '../../components/common/SubscriptionGate';

const NS = 'ai.screens.negotiator';

const NEGOTIATION_SCENARIOS = [
  { id: 's1', titleKey: 'scenario1Title', descKey: 'scenario1Desc', icon: 'call', color: '#2980B9', savingsKey: 'scenario1Savings', category: 'bills' },
  { id: 's2', titleKey: 'scenario2Title', descKey: 'scenario2Desc', icon: 'briefcase', color: '#27AE60', savingsKey: 'scenario2Savings', category: 'career' },
  { id: 's3', titleKey: 'scenario3Title', descKey: 'scenario3Desc', icon: 'car', color: '#E74C3C', savingsKey: 'scenario3Savings', category: 'purchase' },
  { id: 's4', titleKey: 'scenario4Title', descKey: 'scenario4Desc', icon: 'construct', color: '#F5A623', savingsKey: 'scenario4Savings', category: 'home' },
  { id: 's5', titleKey: 'scenario5Title', descKey: 'scenario5Desc', icon: 'medical', color: '#8E44AD', savingsKey: 'scenario5Savings', category: 'health' },
  { id: 's6', titleKey: 'scenario6Title', descKey: 'scenario6Desc', icon: 'card', color: '#16A085', savingsKey: 'scenario6Savings', category: 'subscriptions' },
];

// Bill categories that are realistically negotiable (matches the "Bill
// Negotiation Script" scenario above) — used to estimate real potential
// savings from the family's actual bills/subscriptions, instead of a
// hardcoded placeholder number.
const NEGOTIABLE_BILL_CATEGORIES = ['Insurance', 'Internet', 'Phone', 'Utilities', 'Subscriptions'];
// Conservative, commonly-cited average discount achievable by asking a
// provider to match a competitor's rate or requesting a loyalty discount.
const ESTIMATED_NEGOTIATION_RATE = 0.1;

type BriefingPriority = 'critical' | 'high' | 'medium' | 'low';

interface BriefingItem {
  time: string;
  priority: BriefingPriority;
  action: string;
  icon: string;
  color: string;
}

function useChiefOfStaffBriefings(): BriefingItem[] {
  const { t } = useTranslation('ai');
  const bills = useFinanceStore((s) => s.bills);
  const vehicles = useOperationsStore((s) => s.vehicles);
  const tasks = useFamilyStore((s) => s.tasks);
  const sosAlerts = useGuardianStore((s) => s.sosAlerts);

  const today = new Date();
  const in7Days = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);

  const briefings: BriefingItem[] = [];

  // SOS alerts — highest priority
  const unresolvedSOS = sosAlerts.filter((a) => !a.isResolved);
  unresolvedSOS.forEach((alert) => {
    briefings.push({
      time: new Date(alert.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      priority: 'critical',
      action: t(`${NS}.sosAction`, { deviceId: alert.deviceId }),
      icon: 'warning',
      color: '#E74C3C',
    });
  });

  // Bills due within 7 days
  const billsDue = bills.filter((b) => {
    if (b.status === 'paid') return false;
    const due = new Date(b.dueDate);
    return due >= today && due <= in7Days;
  });
  billsDue.forEach((bill) => {
    const daysUntil = Math.ceil((new Date(bill.dueDate).getTime() - today.getTime()) / 86400000);
    const priority: BriefingPriority = daysUntil <= 1 ? 'critical' : daysUntil <= 3 ? 'high' : 'medium';
    briefings.push({
      time: new Date(bill.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      priority,
      action: t(`${NS}.billDueAction`, { count: daysUntil, name: bill.name, amount: bill.amount }),
      icon: 'cash',
      color: priority === 'critical' ? '#E74C3C' : priority === 'high' ? '#E74C3C' : '#F5A623',
    });
  });

  // Overdue bills
  const overdueBills = bills.filter((b) => b.status !== 'paid' && new Date(b.dueDate) < today);
  overdueBills.forEach((bill) => {
    const days = Math.floor((today.getTime() - new Date(bill.dueDate).getTime()) / 86400000);
    briefings.push({
      time: t(`${NS}.overdueLabel`),
      priority: 'high',
      action: t(`${NS}.billOverdueAction`, { count: days, name: bill.name, amount: bill.amount }),
      icon: 'alert-circle',
      color: '#E74C3C',
    });
  });

  // Vehicles
  vehicles.forEach((v) => {
    if (!v.nextService) return;
    const next = new Date(v.nextService);
    const daysUntil = Math.ceil((next.getTime() - today.getTime()) / 86400000);
    if (next <= in7Days) {
      briefings.push({
        time: daysUntil <= 0 ? t(`${NS}.overdueLabel`) : `${daysUntil}d`,
        priority: daysUntil <= 0 ? 'high' : 'medium',
        action: daysUntil <= 0
          ? t(`${NS}.vehicleOverdueAction`, { year: v.year, make: v.make, model: v.model })
          : t(`${NS}.vehicleDueAction`, { year: v.year, make: v.make, model: v.model, days: daysUntil }),
        icon: 'car',
        color: daysUntil <= 0 ? '#E74C3C' : '#F5A623',
      });
    }
  });

  // Overdue tasks (max 3)
  const overdueTasks = tasks
    .filter((task) => task.status !== 'completed' && task.dueDate && new Date(task.dueDate) < today)
    .slice(0, 3);
  overdueTasks.forEach((task) => {
    const days = Math.floor((today.getTime() - new Date(task.dueDate!).getTime()) / 86400000);
    briefings.push({
      time: `${days}d ago`,
      priority: task.priority === 'high' ? 'high' : 'medium',
      action: t(`${NS}.taskOverdueAction`, { count: days, title: task.title }),
      icon: 'checkbox',
      color: task.priority === 'high' ? '#E74C3C' : '#F5A623',
    });
  });

  if (briefings.length === 0) {
    briefings.push({
      time: t(`${NS}.allClearLabel`),
      priority: 'low',
      action: t(`${NS}.allClearAction`),
      icon: 'checkmark-circle',
      color: '#27AE60',
    });
  }

  return briefings.slice(0, 8);
}

export function NegotiatorScreen({ navigation }: any) {
  const { t } = useTranslation('ai');
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const [activeTab, setActiveTab] = useState<'chief' | 'negotiate' | 'conflicts' | 'chat'>('chief');
  const [selectedScenario, setSelectedScenario] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const voice = useVoiceInput({ onResult: (text) => handleChatSend(text) });
  const [chatHistory, setChatHistory] = useState<AIMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const chatScrollRef = useRef<ScrollView>(null);
  const { conflicts } = useAutomationStore();
  const { bills, subscriptions } = useFinanceStore();
  const familyContext = useFamilyContextString();

  const CHIEF_OF_STAFF_BRIEFINGS = useChiefOfStaffBriefings();
  const openConflicts = conflicts.filter((c) => c.status !== 'resolved');

  // Real estimate, not a hardcoded placeholder — 10% of what's actually
  // being spent on negotiable bill categories and active subscriptions.
  // This is genuinely an estimate (nothing here tracks realized outcomes
  // of an actual negotiation), so it's labeled "Potential Savings" rather
  // than implying money already saved.
  const potentialSavings = useMemo(() => {
    const billSavings = bills
      .filter((b) => NEGOTIABLE_BILL_CATEGORIES.includes(b.category))
      .reduce((sum, b) => sum + b.amount * ESTIMATED_NEGOTIATION_RATE, 0);
    const subSavings = subscriptions
      .filter((s) => s.isActive)
      .reduce((sum, s) => {
        const monthly = s.billingCycle === 'monthly' ? s.amount : s.billingCycle === 'quarterly' ? s.amount / 3 : s.amount / 12;
        return sum + monthly * ESTIMATED_NEGOTIATION_RATE;
      }, 0);
    return Math.round(billSavings + subSavings);
  }, [bills, subscriptions]);

  const handleChatSend = async (text?: string) => {
    const msg = text ?? chatInput.trim();
    if (!msg || chatLoading) return;
    setChatInput('');
    const newHistory: AIMessage[] = [...chatHistory, { role: 'user', content: msg }];
    setChatHistory(newHistory);
    setChatLoading(true);
    setSuggestions([]);
    setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 100);
    const result = await chatWithNegotiator({ message: msg, history: chatHistory, context: familyContext });
    const modelHistory: AIMessage[] = [...newHistory, { role: 'model', content: result.reply }];
    setChatHistory(modelHistory);
    setSuggestions(result.suggestions);
    setChatLoading(false);
    setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 100);
  };

  const handleNegotiate = (scenario: typeof NEGOTIATION_SCENARIOS[0]) => {
    const title = t(`${NS}.${scenario.titleKey}`);
    const desc = t(`${NS}.${scenario.descKey}`);
    const savings = t(`${NS}.${scenario.savingsKey}`);
    Alert.alert(
      title,
      t(`${NS}.negotiateAlertBody`, { savings }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t(`${NS}.startSessionBtn`), onPress: () => { setActiveTab('chat'); handleChatSend(t(`${NS}.helpMeWithMsg`, { title, desc })); } },
      ]
    );
  };

  const screenHeader = (
      <LinearGradient colors={['#0D2137', '#0F2952']} style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <View style={styles.headerTop}>
          <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.back}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{t('ai.negotiator')}</Text>
            <Text style={styles.headerSub}>{t(`${NS}.headerSub`)}</Text>
          </View>
          <View style={styles.aiChip}>
            <Ionicons name="sparkles" size={14} color={colors.secondary} />
            <Text style={styles.aiChipText}>{t(`${NS}.aiActive`)}</Text>
          </View>
          <AIResetMenu actions={[
            { label: t(`${NS}.resetClearChatLabel`), description: t(`${NS}.resetClearChatDesc`), icon: 'chatbubble-outline', danger: true, onPress: () => setChatHistory([]) },
          ]} />
        </View>

        <View style={styles.briefingCard}>
          <Text style={styles.briefingTitle}>{t(`${NS}.briefingTitle`)}</Text>
          <Text style={styles.briefingDate}>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
          <View style={styles.briefingStats}>
            <View style={styles.bStat}><Text style={styles.bStatVal}>{CHIEF_OF_STAFF_BRIEFINGS.filter((b) => b.priority === 'high' || b.priority === 'critical').length}</Text><Text style={styles.bStatLabel}>{t(`${NS}.briefingStatUrgent`)}</Text></View>
            <View style={styles.bStat}><Text style={styles.bStatVal}>{openConflicts.length}</Text><Text style={styles.bStatLabel}>{t(`${NS}.briefingStatOpenConflicts`)}</Text></View>
            <View style={styles.bStat}><Text style={styles.bStatVal}>${potentialSavings}</Text><Text style={styles.bStatLabel}>{t(`${NS}.briefingStatPotentialSavings`)}</Text></View>
          </View>
        </View>

    <View style={styles.tabs}>
            {(['chief', 'negotiate', 'conflicts', 'chat'] as const).map((tab) => (
              <Pressable accessibilityRole="button" key={tab} onPress={() => setActiveTab(tab)} style={[styles.tab, activeTab === tab && styles.tabActive]}>
                <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
                  {tab === 'chief' ? t(`${NS}.tabBriefing`) : tab === 'negotiate' ? t(`${NS}.tabScripts`) : tab === 'conflicts' ? t(`${NS}.tabConflicts`) : t(`${NS}.tabChat`)}
                </Text>
              </Pressable>
            ))}
          </View>
</LinearGradient>

  );
  const screenCompact = (
    <LinearGradient
      colors={['#0D2137', '#0F2952']}
      start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={{ paddingTop: insets.top, paddingBottom: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
    >
      <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={{ padding: 8, marginRight: 4, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 20 }}>
        <Ionicons name="arrow-back" size={22} color="#fff" />
      </Pressable>
      <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800', letterSpacing: -0.3 }}>{t(`${NS}.compactTitle`)}</Text>
      <View />
    </LinearGradient>
  );

  return (
    <SubscriptionGate requiredTier="premium" featureName="AI Negotiator">
    <View style={styles.container}>
      <StatusBar style="light" />

      

      <CollapsibleHeader fullHeader={screenHeader} compactHeader={screenCompact}>
        {({ onScroll, onScrollEndDrag, onMomentumScrollEnd, scrollEventThrottle, contentPaddingTop }) => (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior="padding"
            keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
          >
            <ScrollView
              ref={activeTab === 'chat' ? chatScrollRef : undefined}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                styles.content,
                {
                  paddingTop: contentPaddingTop,
                  paddingBottom: activeTab === 'chat' ? tabBarInset + 96 : 100,
                },
              ]}
              onScroll={onScroll}
              onScrollEndDrag={onScrollEndDrag}
              onMomentumScrollEnd={onMomentumScrollEnd}
              scrollEventThrottle={scrollEventThrottle}
            >
              {activeTab === 'chief' &&
                CHIEF_OF_STAFF_BRIEFINGS.map((item, i) => (
                  <Card key={i} style={styles.briefItem} variant="elevated">
                    <View style={styles.briefRow}>
                      <View style={styles.briefTime}>
                        <Text style={styles.briefTimeText}>{item.time}</Text>
                      </View>
                      <View style={[styles.briefIconBg, { backgroundColor: item.color + '15' }]}>
                        <Ionicons name={item.icon as keyof typeof Ionicons.glyphMap} size={18} color={item.color} />
                      </View>
                      <Text style={styles.briefAction}>{item.action}</Text>
                      <Badge
                        label={item.priority}
                        variant={
                          item.priority === 'critical' || item.priority === 'high'
                            ? 'danger'
                            : item.priority === 'medium'
                              ? 'warning'
                              : 'neutral'
                        }
                        size="sm"
                      />
                    </View>
                  </Card>
                ))}

              {activeTab === 'negotiate' && (
                <View style={styles.scenariosGrid}>
                  {NEGOTIATION_SCENARIOS.map((s) => (
                    <Pressable accessibilityRole="button"
                      key={s.id}
                      onPress={() => handleNegotiate(s)}
                      style={[styles.scenarioCard, { borderLeftColor: s.color }]}
                    >
                      <View style={[styles.scenarioIcon, { backgroundColor: s.color + '15' }]}>
                        <Ionicons name={s.icon as any} size={24} color={s.color} />
                      </View>
                      <Text style={styles.scenarioTitle}>{t(`${NS}.${s.titleKey}`)}</Text>
                      <Text style={styles.scenarioDesc}>{t(`${NS}.${s.descKey}`)}</Text>
                      <View style={styles.savingsBadge}>
                        <Ionicons name="trending-up" size={12} color={colors.success} />
                        <Text style={styles.savingsText}>{t(`${NS}.${s.savingsKey}`)}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}

              {activeTab === 'conflicts' && (
                <>
                  {openConflicts.length === 0 ? (
                    <View style={styles.emptyState}>
                      <Ionicons name="checkmark-circle" size={60} color={colors.success} />
                      <Text style={styles.emptyTitle}>{t(`${NS}.noOpenConflictsTitle`)}</Text>
                      <Text style={styles.emptyDesc}>
                        {t(`${NS}.noOpenConflictsDesc`)}
                      </Text>
                    </View>
                  ) : (
                    openConflicts.map((conflict) => (
                      <Card key={conflict.id} style={styles.conflictCard} variant="elevated">
                        <View style={styles.conflictHeader}>
                          <Badge
                            label={conflict.severity}
                            variant={
                              conflict.severity === 'high'
                                ? 'danger'
                                : conflict.severity === 'medium'
                                  ? 'warning'
                                  : 'neutral'
                            }
                            size="sm"
                          />
                          <Badge label={conflict.status.replace('_', ' ')} variant="neutral" size="sm" />
                        </View>
                        <Text style={styles.conflictTitle}>{conflict.title}</Text>
                        <Text style={styles.conflictDesc}>{conflict.description}</Text>
                        {conflict.aiSuggestion && (
                          <View style={styles.aiSuggestion}>
                            <Ionicons name="sparkles" size={14} color={colors.secondary} />
                            <Text style={styles.aiSuggestionText}>{conflict.aiSuggestion}</Text>
                          </View>
                        )}
                      </Card>
                    ))
                  )}
                </>
              )}

              {activeTab === 'chat' && (
                <View style={styles.chatPanel}>
                  {chatHistory.length === 0 && (
                    <View style={styles.chatEmpty}>
                      <Text style={styles.chatEmptyTitle}>{t(`${NS}.chatEmptyTitle`)}</Text>
                      <Text style={styles.chatEmptyDesc}>
                        {t(`${NS}.chatEmptyDesc`)}
                      </Text>

                      {[
                        t(`${NS}.chatStarter1`),
                        t(`${NS}.chatStarter2`),
                        t(`${NS}.chatStarter3`),
                      ].map((q) => (
                        <Pressable accessibilityRole="button" key={q} style={styles.chatStarter} onPress={() => handleChatSend(q)}>
                          <Text style={styles.chatStarterText}>{q}</Text>
                          <Ionicons name="arrow-forward" size={14} color="#0F2952" />
                        </Pressable>
                      ))}
                    </View>
                  )}

                  {chatHistory.map((m, i) => (
                    <View
                      key={i}
                      style={[
                        styles.chatBubble,
                        m.role === 'user' ? styles.chatBubbleUser : styles.chatBubbleAI,
                      ]}
                    >
                      <Text style={m.role === 'user' ? styles.chatBubbleUserText : styles.chatBubbleAIText}>
                        {m.content}
                      </Text>
                    </View>
                  ))}

                  {chatLoading && (
                    <View style={[styles.chatBubble, styles.chatBubbleAI]}>
                      <ActivityIndicator size="small" color="#0F2952" />
                    </View>
                  )}

                  {suggestions.length > 0 &&
                    !chatLoading &&
                    suggestions.map((s) => (
                      <Pressable accessibilityRole="button" key={s} style={styles.chatSuggestion} onPress={() => handleChatSend(s)}>
                        <Text style={styles.chatSuggestionText}>{s}</Text>
                      </Pressable>
                    ))}
                </View>
              )}
            </ScrollView>

            {activeTab === 'chat' && (
              <View
                style={[
                  styles.chatInputDock,
                  {
                    paddingBottom: tabBarInset,
                  },
                ]}
              >
                <ChatInputBar
                  value={chatInput}
                  onChangeText={setChatInput}
                  onSend={() => handleChatSend()}
                  onMicPressIn={voice.start}
                  onMicPressOut={voice.stop}
                  onMicCancel={voice.cancel}
                  isListening={voice.isListening}
                  partialTranscript={voice.partial}
                  placeholder={t(`${NS}.chatPlaceholder`)}
                  bottomPadding={8}
                  accentColor="#0F2952"
                />
              </View>
            )}
          </KeyboardAvoidingView>
        )}
      </CollapsibleHeader>

    </View>
    </SubscriptionGate>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 20, paddingBottom: 8 },
  headerTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  back: { marginRight: 12 },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#fff' },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
  aiChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(245,166,35,0.2)', borderRadius: 12, paddingVertical: 5, paddingHorizontal: 10 },
  aiChipText: { fontSize: 11, fontWeight: '700', color: colors.secondary },
  briefingCard: { backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 14, padding: 14 },
  briefingTitle: { fontSize: 16, fontWeight: '800', color: '#fff', marginBottom: 2 },
  briefingDate: { fontSize: 12, color: 'rgba(255,255,255,0.6)', marginBottom: 14 },
  briefingStats: { flexDirection: 'row', justifyContent: 'space-around' },
  bStat: { alignItems: 'center' },
  bStatVal: { fontSize: 18, fontWeight: '800', color: '#fff' },
  bStatLabel: { fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
  tabs: { flexDirection: 'row', backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flex: 1, paddingVertical: 14, alignItems: 'center' },
  tabActive: { borderBottomWidth: 2.5, borderBottomColor: colors.primary },
  tabText: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  tabTextActive: { color: colors.primary },
  content: { padding: 16 },
  briefItem: { marginBottom: 8, borderRadius: 12 },
  briefRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  briefTime: { width: 40 },
  briefTimeText: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  briefIconBg: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  briefAction: { flex: 1, fontSize: 13, color: colors.text, lineHeight: 18 },
  scenariosGrid: { gap: 12 },
  scenarioCard: { backgroundColor: colors.card, borderRadius: 14, padding: 16, borderLeftWidth: 4, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8, elevation: 2 },
  scenarioIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  scenarioTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 4 },
  scenarioDesc: { fontSize: 13, color: colors.textSecondary, lineHeight: 18, marginBottom: 10 },
  savingsBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  savingsText: { fontSize: 12, fontWeight: '700', color: colors.success },
  conflictCard: { marginBottom: 12, borderRadius: 14 },
  conflictHeader: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  conflictTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 6 },
  conflictDesc: { fontSize: 13, color: colors.textSecondary, lineHeight: 18, marginBottom: 10 },
  aiSuggestion: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: colors.secondary + '10', borderRadius: 10, padding: 10 },
  aiSuggestionText: { flex: 1, fontSize: 12, color: colors.text, lineHeight: 17 },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 16 },
  emptyDesc: { fontSize: 13, color: colors.textSecondary, marginTop: 8, textAlign: 'center', paddingHorizontal: 32 },
  chatPanel: { flex: 1, minHeight: 420 },
  chatEmpty: { alignItems: 'center', paddingTop: 20, paddingBottom: 8 },
  chatEmptyTitle: { fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 },
  chatEmptyDesc: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginBottom: 20 },
  chatStarter: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EEF2FA', borderRadius: 12, padding: 14, marginBottom: 8, width: '100%' },
  chatStarterText: { flex: 1, fontSize: 14, color: '#0F2952', fontWeight: '500' },
  chatBubble: { borderRadius: 16, padding: 12, marginBottom: 10, maxWidth: '85%' },
  chatBubbleUser: { backgroundColor: '#0F2952', alignSelf: 'flex-end' },
  chatBubbleAI: { backgroundColor: colors.card, alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border },
  chatBubbleUserText: { fontSize: 14, color: '#fff', lineHeight: 20 },
  chatBubbleAIText: { fontSize: 14, color: colors.text, lineHeight: 20 },
  chatSuggestion: { backgroundColor: '#EEF2FA', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14, marginBottom: 6, alignSelf: 'flex-start' },
  chatSuggestionText: { fontSize: 13, color: '#0F2952', fontWeight: '500' },
  chatInputDock: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border },
  chatInputRow: { flexDirection: 'row', alignItems: 'flex-end', padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, gap: 10 },
  chatInput: { flex: 1, backgroundColor: colors.card, borderRadius: 22, paddingVertical: 10, paddingHorizontal: 16, fontSize: 14, color: colors.text, maxHeight: 100, borderWidth: 1, borderColor: colors.border },
  chatSendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#0F2952', alignItems: 'center', justifyContent: 'center' },
});
