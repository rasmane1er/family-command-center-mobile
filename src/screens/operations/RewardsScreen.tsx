import React, { useState, useEffect, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAuthStore } from '../../store/useAuthStore';
import { View, Text, StyleSheet, ScrollView, Pressable, Alert, TextInput, Modal } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { format } from 'date-fns';
import { ar, de, enUS, es, fr, it, ja, ko, ptBR, zhCN } from 'date-fns/locale';
import { colors } from '../../theme/colors';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { ProgressBar } from '../../components/common/ProgressBar';
import { useFamilyStore } from '../../store/useFamilyStore';
import { useNotificationsStore } from '../../store/useNotificationsStore';
import { CollapsibleHeader } from '../../components/common/CollapsibleHeader';
import { useTranslation } from 'react-i18next';
import type { RewardCatalogItem } from '../../types';

import { generateId } from '../../utils/generateId';
import { KeyboardSafeView } from '../../components/common/KeyboardSafeView';

const REWARD_COLORS = ['#8E44AD', '#F5A623', '#2C3E50', '#E74C3C', '#E91E63', '#27AE60', '#2980B9', '#9B59B6'];
const DATE_LOCALES: Record<string, typeof enUS> = { ar, de, en: enUS, es, fr, it, ja, ko, pt: ptBR, zh: zhCN };

// Only badges the app has the data to award: tasks a child completed, and the
// points they hold now.
const TASK_STAR_GOAL = 10;
const SAVER_GOAL = 500;
const ACHIEVEMENT_BADGES = [
  { id: 'taskStar', key: 'TaskStar', icon: 'star', color: '#F5A623', goal: TASK_STAR_GOAL },
  { id: 'saver', key: 'Saver', icon: 'wallet', color: '#8E44AD', goal: SAVER_GOAL },
] as const;

export function RewardsScreen({ navigation, route }: any) {
  const { t, i18n } = useTranslation('ops');
  const insets = useSafeAreaInsets();
  const [selectedChild, setSelectedChild] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'store' | 'achievements' | 'history'>('store');
  const [showRewardForm, setShowRewardForm] = useState(false);
  const [editingReward, setEditingReward] = useState<RewardCatalogItem | null>(null);
  const [rewardName, setRewardName] = useState('');
  const [rewardDesc, setRewardDesc] = useState('');
  const [rewardCost, setRewardCost] = useState('');
  const [rewardMinutes, setRewardMinutes] = useState('');
  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustAmount, setAdjustAmount] = useState('');
  const members = useFamilyStore((s) => s.members);
  const activeMemberId = useFamilyStore((s) => s.activeMemberId);
  const rewards = useFamilyStore((s) => s.rewards);
  const rewardCatalog = useFamilyStore((s) => s.rewardCatalog);
  const tasks = useFamilyStore((s) => s.tasks);
  const updateMember = useFamilyStore((s) => s.updateMember);
  const addReward = useFamilyStore((s) => s.addReward);
  const clearRewardHistory = useFamilyStore((s) => s.clearRewardHistory);
  const addRewardCatalogItem = useFamilyStore((s) => s.addRewardCatalogItem);
  const updateRewardCatalogItem = useFamilyStore((s) => s.updateRewardCatalogItem);
  const deleteRewardCatalogItem = useFamilyStore((s) => s.deleteRewardCatalogItem);
  const hydrateRewards = useFamilyStore((s) => s.hydrateRewards);
  const fetchFromServer = useFamilyStore((s) => s.fetchFromServer);
  const fetchRewardCatalog = useFamilyStore((s) => s.fetchRewardCatalog);
  const seedRewardCatalogDefaults = useFamilyStore((s) => s.seedRewardCatalogDefaults);
  const family = useFamilyStore((s) => s.family);
  const addNotification = useNotificationsStore((s) => s.addNotification);

  // Not every way in passes who is looking, so fall back to the signed-in member.
  const role = route?.params?.role ?? members.find((m) => m.id === activeMemberId)?.role;
  const isChild = role === 'child';
  const memberId = route?.params?.memberId ?? (isChild ? activeMemberId : undefined);

  // Catalog seeding runs after the real fetch resolves so it only fires for a
  // family that is still empty on the server, not on every reinstall.
  useEffect(() => {
    fetchRewardCatalog().then(() => seedRewardCatalogDefaults((key) => t(key)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Children earn and spend on their own phones, so balances and history are
  // reloaded every time this screen is shown.
  useFocusEffect(
    useCallback(() => {
      fetchFromServer();
      hydrateRewards();
    }, [fetchFromServer, hydrateRewards]),
  );

  const children = members.filter((m) => m.role === 'child');
  const visibleChildren = isChild && memberId ? children.filter((child) => child.id === memberId) : children;
  const activeChild = visibleChildren.find((c) => c.id === selectedChild) || visibleChildren[0];

  const nextLevelPoints = activeChild ? (activeChild.level || 1) * 500 : 500;
  const levelProgress = activeChild ? (activeChild.points % 500) / 500 : 0;

  const completedTaskCount = activeChild
    ? tasks.filter((task) => task.completedBy === activeChild.id && task.status === 'completed').length
    : 0;
  const badgesWithStatus = ACHIEVEMENT_BADGES.map((badge) => ({
    ...badge,
    earned: badge.id === 'taskStar' ? completedTaskCount >= badge.goal : (activeChild?.points ?? 0) >= badge.goal,
  }));

  // Everything on this screen is scoped to the chosen child, history included.
  const childRewardHistory = activeChild
    ? rewards
        .filter((r) => r.memberId === activeChild.id)
        .sort((a, b) => (b.redeemedAt ?? '').localeCompare(a.redeemedAt ?? ''))
    : [];

  // The balance can move while it is on screen (a chore done on the child's
  // phone), and saving an old one would wipe those points.
  const latestBalance = async (childId: string) => {
    await fetchFromServer();
    return useFamilyStore.getState().members.find((m) => m.id === childId)?.points ?? 0;
  };

  const notEnough = (missing: number) =>
    Alert.alert(t('rewards.notEnoughTitle'), t('rewards.notEnoughBody', { points: missing }));

  const handleRedeem = (reward: RewardCatalogItem) => {
    if (!activeChild) return;
    if ((activeChild.points || 0) < reward.cost) {
      notEnough(reward.cost - (activeChild.points || 0));
      return;
    }
    Alert.alert(
      t('rewards.confirmTitle', { name: reward.name }),
      t('rewards.confirmBody', { cost: reward.cost, points: activeChild.points }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('rewards.redeemNow'),
          onPress: async () => {
            const balance = await latestBalance(activeChild.id);
            if (balance < reward.cost) {
              notEnough(reward.cost - balance);
              return;
            }
            updateMember(activeChild.id, { points: balance - reward.cost });
            // The History tab reads this same rewards array.
            addReward({
              id: generateId(),
              familyId: useAuthStore.getState().familyId ?? family?.id ?? '',
              memberId: activeChild.id,
              title: reward.name,
              description: reward.description,
              pointsCost: reward.cost,
              category: 'store',
              isRedeemed: true,
              redeemedAt: new Date().toISOString(),
              icon: reward.icon,
              color: reward.color,
              ...(reward.screenMinutes ? { screenMinutes: reward.screenMinutes } : {}),
            });
            const details = { name: activeChild.name, reward: reward.name, cost: reward.cost };
            addNotification({
              type: 'achievement',
              isRead: false,
              title: t('rewards.notifTitle'),
              body: t('rewards.notifBody', details),
              action: { label: t('rewards.viewRewards'), route: 'Rewards' },
              memberId: activeChild.id,
            });
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert(t('rewards.redeemedTitle'), t('rewards.redeemedBody', details));
          },
        },
      ]
    );
  };

  // Parent-only, as are the controls that open these.
  const openRewardForm = (item: RewardCatalogItem | null) => {
    setEditingReward(item);
    setRewardName(item?.name ?? '');
    setRewardDesc(item?.description ?? '');
    setRewardCost(item ? String(item.cost) : '');
    setRewardMinutes(item?.screenMinutes ? String(item.screenMinutes) : '');
    setShowRewardForm(true);
  };

  const handleSaveReward = () => {
    const cost = Number(rewardCost.trim());
    if (!rewardName.trim() || !Number.isInteger(cost) || cost <= 0) {
      Alert.alert(t('rewards.missingTitle'), t('rewards.missingBody'));
      return;
    }
    const screenMinutes = Math.min(1440, Math.max(0, Math.round(Number(rewardMinutes.trim()) || 0)));
    const details = {
      name: rewardName.trim(),
      description: rewardDesc.trim(),
      cost,
      // Sent as 0 only to clear minutes the reward already had.
      ...(screenMinutes || editingReward?.screenMinutes ? { screenMinutes } : {}),
    };
    if (editingReward) {
      updateRewardCatalogItem(editingReward.id, details);
    } else {
      addRewardCatalogItem({
        ...details,
        id: generateId(),
        familyId: useAuthStore.getState().familyId ?? family?.id ?? '',
        icon: 'gift',
        color: REWARD_COLORS[rewardCatalog.length % REWARD_COLORS.length],
      });
    }
    setShowRewardForm(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };

  const handleRemoveReward = (item: RewardCatalogItem) => {
    Alert.alert(t('rewards.removeTitle'), t('rewards.removeBody', { name: item.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('rewards.remove'),
        style: 'destructive',
        onPress: () => {
          deleteRewardCatalogItem(item.id);
          setShowRewardForm(false);
        },
      },
    ]);
  };

  const closeAdjust = () => {
    setShowAdjust(false);
    setAdjustAmount('');
  };

  const handleAdjust = async (direction: 1 | -1) => {
    if (!activeChild) return;
    const amount = Number(adjustAmount.trim());
    if (!Number.isInteger(amount) || amount <= 0) {
      Alert.alert(t('rewards.missingTitle'), t('rewards.adjustInvalid'));
      return;
    }
    closeAdjust();
    const balance = await latestBalance(activeChild.id);
    updateMember(activeChild.id, { points: Math.max(0, balance + direction * amount) });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };

  // Deletes the records only; points already spent are not refunded.
  const handleClearHistory = () => {
    if (!activeChild) return;
    Alert.alert(t('rewards.clearTitle'), t('rewards.clearBody', { name: activeChild.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('rewards.clearHistory'),
        style: 'destructive',
        onPress: () => {
          clearRewardHistory(activeChild.id);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        },
      },
    ]);
  };

  const goBack = () =>
    route?.params?.source === 'dashboard' ? navigation.getParent()?.navigate('Home') : navigation.goBack();

  const backButton = (
    <Pressable accessibilityRole="button" accessibilityLabel={t('rewards.back')} onPress={goBack} style={styles.back}>
      <Ionicons name="arrow-back" size={24} color="#fff" />
    </Pressable>
  );

  const screenHeader = (
    <LinearGradient colors={['#F5A623', '#E67E22']} style={[styles.header, { paddingTop: insets.top + 6 }]}>
      <View style={styles.headerTop}>
        {backButton}
        <Text style={styles.headerTitle}>{t('rewards.centerTitle')}</Text>
        {!isChild ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('rewards.addReward')} style={styles.settingsBtn} onPress={() => openRewardForm(null)}>
            <Ionicons name="add" size={22} color="#fff" />
          </Pressable>
        ) : (
          <View style={styles.settingsBtn} />
        )}
      </View>

      {/* Child selector */}
      {!isChild && visibleChildren.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.childScroll}
          contentContainerStyle={styles.childScrollContent}
        >
          {visibleChildren.map((child) => {
            const isActive = activeChild?.id === child.id;
            return (
              <Pressable accessibilityRole="button"
                key={child.id}
                onPress={() => setSelectedChild(child.id)}
                style={[styles.childChip, isActive && styles.childChipActive]}
              >
                <View style={[styles.childAvatar, { backgroundColor: child.avatarColor }]}>
                  <Text style={styles.childAvatarText}>{child.name.charAt(0).toUpperCase()}</Text>
                </View>
                <Text style={[styles.childName, isActive && { color: '#E67E22' }]} numberOfLines={1}>
                  {child.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Points display */}
      {activeChild && (
        <View style={styles.pointsCard}>
          <View style={styles.pointsLeft}>
            <View style={styles.trophyBg}>
              <Ionicons name="trophy" size={26} color={colors.secondary} />
            </View>
            <View style={styles.pointsText}>
              <Text style={styles.pointsValue}>{(activeChild.points || 0).toLocaleString()}</Text>
              <Text style={styles.pointsLabel}>{t('rewards.pointsAvailable')}</Text>
            </View>
          </View>
          {!isChild && (
            <Pressable accessibilityRole="button" accessibilityLabel={t('rewards.adjustPoints')} style={styles.adjustBtn} onPress={() => setShowAdjust(true)}>
              <Ionicons name="create-outline" size={20} color="#fff" />
            </Pressable>
          )}
          <View style={styles.levelBadge}>
            <Text style={styles.levelLabel}>{t('rewards.level')}</Text>
            <Text style={styles.levelValue}>{activeChild.level || 1}</Text>
          </View>
        </View>
      )}
      {activeChild && (
        <View style={styles.levelProgress}>
          <Text style={styles.levelProgressText}>
            {t('rewards.levelProgress', { level: (activeChild.level || 1) + 1, points: nextLevelPoints - (activeChild.points % 500) })}
          </Text>
          <ProgressBar progress={levelProgress} color="#fff" height={6} />
        </View>
      )}

      <View style={styles.tabs}>
        {([['store', 'tabStore'], ['achievements', 'tabAchievements'], ['history', 'tabHistory']] as const).map(([tab, label]) => (
          <Pressable accessibilityRole="button" key={tab} onPress={() => setActiveTab(tab)} style={[styles.tabChip, activeTab === tab && styles.tabChipActive]}>
            <Text style={[styles.tabChipText, activeTab === tab && { color: '#E67E22' }]} numberOfLines={1}>
              {t(`rewards.${label}`)}
            </Text>
          </Pressable>
        ))}
      </View>
    </LinearGradient>
  );

  const screenCompact = (
    <LinearGradient colors={['#F5A623', '#E67E22']} style={{ paddingTop: insets.top, paddingBottom: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {backButton}
      <Text style={styles.headerTitle}>{t('rewards.centerTitle')}</Text>
      <Text style={styles.compactPoints}>
        {activeChild ? t('rewards.ptsAmount', { points: (activeChild.points || 0).toLocaleString() }) : ''}
      </Text>
    </LinearGradient>
  );

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <CollapsibleHeader fullHeader={screenHeader} compactHeader={screenCompact}>
        {({ onScroll, onScrollEndDrag, onMomentumScrollEnd, scrollEventThrottle, contentPaddingTop }) => (
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: 100, paddingTop: contentPaddingTop }]}
            onScroll={onScroll}
            onScrollEndDrag={onScrollEndDrag}
            onMomentumScrollEnd={onMomentumScrollEnd}
            scrollEventThrottle={scrollEventThrottle}
          >
            {activeTab === 'store' && (
              <>
                {rewardCatalog.length === 0 && (
                  <View style={styles.emptyState}>
                    <Ionicons name="gift-outline" size={56} color={colors.textMuted} />
                    <Text style={styles.emptyTitle}>{t('rewards.noRewards')}</Text>
                    <Text style={styles.emptyDesc}>{t(isChild ? 'rewards.emptyStoreChild' : 'rewards.emptyStoreParent')}</Text>
                  </View>
                )}
                <View style={styles.storeGrid}>
                  {rewardCatalog.map((reward) => {
                    const points = activeChild?.points || 0;
                    const canAfford = points >= reward.cost;
                    const progress = reward.cost > 0 ? points / reward.cost : 1;
                    const color = reward.color ?? colors.secondary;
                    return (
                      <View key={reward.id} style={styles.rewardCell}>
                        <Pressable accessibilityRole="button"
                          onPress={() => handleRedeem(reward)}
                          style={[styles.rewardCard, { backgroundColor: color + '15' }, canAfford && { borderColor: color }]}
                        >
                          {canAfford ? (
                            <View style={[styles.readyBadge, { backgroundColor: color }]}>
                              <Ionicons name="checkmark" size={12} color="#fff" />
                            </View>
                          ) : (
                            <View style={styles.lockedBadge}>
                              <Ionicons name="lock-closed" size={12} color={colors.textMuted} />
                            </View>
                          )}
                          <View style={[styles.rewardIcon, { backgroundColor: color + '20' }]}>
                            <Ionicons name={(reward.icon as any) ?? 'gift'} size={28} color={color} />
                          </View>
                          <Text style={styles.rewardName}>{reward.name}</Text>
                          <Text style={styles.rewardDesc} numberOfLines={2}>{reward.description}</Text>
                          <View style={styles.rewardCost}>
                            <Ionicons name="star" size={12} color={color} />
                            <Text style={[styles.rewardCostText, { color }]}>{t('rewards.ptsAmount', { points: reward.cost })}</Text>
                          </View>
                          <ProgressBar
                            progress={progress}
                            color={color}
                            backgroundColor={color + '25'}
                            height={5}
                            style={styles.rewardProgress}
                          />
                          <Text style={styles.rewardStatus}>
                            {canAfford ? t('rewards.ready') : t('rewards.toGo', { points: (reward.cost - points).toLocaleString() })}
                          </Text>
                        </Pressable>
                        {!isChild && (
                          <Pressable accessibilityRole="button"
                            accessibilityLabel={`${t('rewards.editReward')}: ${reward.name}`}
                            style={styles.editBtn}
                            hitSlop={10}
                            onPress={() => openRewardForm(reward)}
                          >
                            <Ionicons name="pencil" size={13} color={colors.textSecondary} />
                          </Pressable>
                        )}
                      </View>
                    );
                  })}
                </View>
              </>
            )}

            {activeTab === 'achievements' && (
              <View style={styles.achievementsGrid}>
                {badgesWithStatus.map((badge) => (
                  <View key={badge.id} style={[styles.badgeCard, !badge.earned && styles.badgeCardLocked]}>
                    <View style={[styles.badgeIcon, { backgroundColor: badge.earned ? badge.color + '20' : '#F0F0F0' }]}>
                      <Ionicons name={badge.icon} size={30} color={badge.earned ? badge.color : colors.textMuted} />
                      {!badge.earned && (
                        <View style={styles.badgeLock}>
                          <Ionicons name="lock-closed" size={10} color={colors.textMuted} />
                        </View>
                      )}
                    </View>
                    <Text style={[styles.badgeName, !badge.earned && styles.badgeNameLocked]}>{t(`rewards.badge${badge.key}`)}</Text>
                    <Text style={styles.badgeDesc}>{t(`rewards.badge${badge.key}Desc`, { goal: badge.goal })}</Text>
                  </View>
                ))}
              </View>
            )}

            {activeTab === 'history' && (
              <>
                {!isChild && childRewardHistory.length > 0 && (
                  <Pressable accessibilityRole="button" onPress={handleClearHistory} style={styles.clearHistoryBtn}>
                    <Ionicons name="trash-outline" size={14} color={colors.danger} />
                    <Text style={styles.clearHistoryText}>{t('rewards.clearHistory')}</Text>
                  </Pressable>
                )}
                {childRewardHistory.length > 0 ? (
                  childRewardHistory.map((reward) => (
                    <Card key={reward.id} style={styles.historyCard} variant="elevated">
                      <View style={styles.historyRow}>
                        <View style={[styles.historyIcon, { backgroundColor: (reward.color ?? colors.secondary) + '20' }]}>
                          <Ionicons name={(reward.icon as any) ?? 'gift'} size={20} color={reward.color ?? colors.secondary} />
                        </View>
                        <View style={styles.historyText}>
                          <Text style={styles.historyName}>{reward.title}</Text>
                          <Text style={styles.historyCost}>
                            {t('rewards.historyPoints', { points: reward.pointsCost })}
                            {reward.redeemedAt
                              ? ` · ${format(new Date(reward.redeemedAt), 'PP', { locale: DATE_LOCALES[i18n.language] ?? enUS })}`
                              : ''}
                          </Text>
                        </View>
                        <Badge
                          label={t(reward.isRedeemed ? 'rewards.statusRedeemed' : 'rewards.available')}
                          variant={reward.isRedeemed ? 'neutral' : 'success'}
                          size="sm"
                        />
                      </View>
                    </Card>
                  ))
                ) : (
                  <View style={styles.emptyState}>
                    <Ionicons name="trophy-outline" size={60} color={colors.textMuted} />
                    <Text style={styles.emptyTitle}>{t('rewards.noRewards')}</Text>
                    <Text style={styles.emptyDesc}>{t('rewards.emptyHistory')}</Text>
                  </View>
                )}
              </>
            )}

            {visibleChildren.length === 0 && (
              <View style={styles.emptyState}>
                <Ionicons name="people-outline" size={60} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>{t('rewards.noChildrenTitle')}</Text>
                <Text style={styles.emptyDesc}>{t('rewards.noChildrenBody')}</Text>
              </View>
            )}
          </ScrollView>
        )}
      </CollapsibleHeader>

      <Modal visible={showRewardForm} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowRewardForm(false)}>
        <KeyboardSafeView>
          <ScrollView style={styles.modal} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{t(editingReward ? 'rewards.editReward' : 'rewards.addReward')}</Text>

            <Text style={styles.modalLabel}>{t('rewards.nameLabel')}</Text>
            <TextInput accessibilityLabel={t('rewards.nameLabel')}
              style={styles.modalInput}
              placeholder={t('rewards.namePlaceholder')}
              value={rewardName}
              onChangeText={setRewardName}
              placeholderTextColor={colors.textMuted}
              autoFocus={!editingReward}
            />

            <Text style={styles.modalLabel}>{t('rewards.descLabel')}</Text>
            <TextInput accessibilityLabel={t('rewards.descLabel')}
              style={styles.modalInput}
              placeholder={t('rewards.descPlaceholder')}
              value={rewardDesc}
              onChangeText={setRewardDesc}
              placeholderTextColor={colors.textMuted}
            />

            <Text style={styles.modalLabel}>{t('rewards.costLabel')}</Text>
            <TextInput accessibilityLabel={t('rewards.costLabel')}
              style={styles.modalInput}
              placeholder={t('rewards.costPlaceholder')}
              value={rewardCost}
              onChangeText={setRewardCost}
              keyboardType="number-pad"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={styles.modalLabel}>{t('rewards.minutesLabel')}</Text>
            <TextInput accessibilityLabel={t('rewards.minutesLabel')}
              style={[styles.modalInput, { marginBottom: 24 }]}
              placeholder="30"
              value={rewardMinutes}
              onChangeText={setRewardMinutes}
              keyboardType="number-pad"
              placeholderTextColor={colors.textMuted}
            />

            <Button
              title={t(editingReward ? 'rewards.saveChanges' : 'rewards.addReward')}
              onPress={handleSaveReward}
              fullWidth
              size="lg"
              disabled={!rewardName.trim() || !rewardCost.trim()}
            />
            {editingReward && (
              <Pressable accessibilityRole="button" style={styles.removeBtn} onPress={() => handleRemoveReward(editingReward)}>
                <Ionicons name="trash-outline" size={16} color={colors.danger} />
                <Text style={styles.removeText}>{t('rewards.removeReward')}</Text>
              </Pressable>
            )}
            <Button title={t('common.cancel')} onPress={() => setShowRewardForm(false)} variant="ghost" fullWidth style={{ marginTop: 8 }} />
          </ScrollView>
        </KeyboardSafeView>
      </Modal>

      <Modal visible={showAdjust} animationType="slide" presentationStyle="pageSheet" onRequestClose={closeAdjust}>
        <KeyboardSafeView>
          <ScrollView style={styles.modal} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{t('rewards.adjustTitle', { name: activeChild?.name ?? '' })}</Text>

            <Text style={styles.modalLabel}>{t('rewards.adjustAmount')}</Text>
            <TextInput accessibilityLabel={t('rewards.adjustAmount')}
              style={[styles.modalInput, { marginBottom: 24 }]}
              value={adjustAmount}
              onChangeText={setAdjustAmount}
              keyboardType="number-pad"
              autoFocus
            />

            <Button title={t('rewards.addPoints')} onPress={() => handleAdjust(1)} fullWidth size="lg" disabled={!adjustAmount.trim()} />
            <Button title={t('rewards.takePoints')} onPress={() => handleAdjust(-1)} variant="outline" fullWidth style={{ marginTop: 8 }} disabled={!adjustAmount.trim()} />
            <Button title={t('common.cancel')} onPress={closeAdjust} variant="ghost" fullWidth style={{ marginTop: 8 }} />
          </ScrollView>
        </KeyboardSafeView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 20, paddingBottom: 8 },
  headerTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  back: { marginRight: 12 },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: '800', color: '#fff' },
  settingsBtn: { width: 38, height: 38, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  childScroll: { marginBottom: 14 },
  childScrollContent: { flexDirection: 'row', alignItems: 'center' },
  childChip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 24, paddingVertical: 8, paddingHorizontal: 14, marginRight: 10, minHeight: 44 },
  childChipActive: { backgroundColor: '#fff' },
  childAvatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  childAvatarText: { fontSize: 14, fontWeight: '800', color: '#fff' },
  childName: { fontSize: 14, fontWeight: '700', color: '#fff', maxWidth: 100 },
  pointsCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 16, padding: 14, marginBottom: 12 },
  pointsLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pointsText: { flexShrink: 1 },
  adjustBtn: { width: 38, height: 38, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  compactPoints: { fontSize: 13, fontWeight: '700', color: 'rgba(255,255,255,0.9)' },
  editBtn: { position: 'absolute', top: 10, left: 10, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.85)', alignItems: 'center', justifyContent: 'center' },
  historyText: { flex: 1, marginHorizontal: 12 },
  removeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8, minHeight: 44 },
  removeText: { fontSize: 14, fontWeight: '700', color: colors.danger },
  trophyBg: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  pointsValue: { fontSize: 20, fontWeight: '800', color: '#fff' },
  pointsLabel: { fontSize: 12, color: 'rgba(255,255,255,0.7)' },
  levelBadge: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 8 },
  levelLabel: { fontSize: 10, color: 'rgba(255,255,255,0.7)', fontWeight: '700' },
  levelValue: { fontSize: 18, fontWeight: '800', color: '#fff' },
  levelProgress: { gap: 6 },
  levelProgressText: { fontSize: 12, color: 'rgba(255,255,255,0.8)', fontWeight: '600' },
  tabs: { flexDirection: 'row', gap: 8, marginTop: 14 },
  tabChip: { flex: 1, paddingVertical: 8, borderRadius: 20, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.15)' },
  tabChipActive: { backgroundColor: '#fff' },
  tabChipText: { fontSize: 12, fontWeight: '700', color: 'rgba(255,255,255,0.85)' },
  content: { padding: 16 },
  storeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  rewardCell: { width: '47%' },
  rewardCard: { flexGrow: 1, borderRadius: 16, padding: 14, alignItems: 'center', position: 'relative', borderWidth: 2, borderColor: 'transparent' },
  rewardIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  rewardName: { fontSize: 13, fontWeight: '700', color: colors.text, textAlign: 'center', marginBottom: 4 },
  rewardDesc: { fontSize: 11, color: colors.textSecondary, textAlign: 'center', marginBottom: 8, minHeight: 28 },
  rewardCost: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 },
  rewardCostText: { fontSize: 13, fontWeight: '700' },
  rewardProgress: { width: '100%', marginBottom: 6 },
  rewardStatus: { fontSize: 10, fontWeight: '600', color: colors.textMuted, textAlign: 'center' },
  readyBadge: { position: 'absolute', top: 10, right: 10, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  lockedBadge: { position: 'absolute', top: 10, right: 10, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.06)' },
  achievementsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  badgeCard: { width: '30%', alignItems: 'center', gap: 6, padding: 10 },
  badgeCardLocked: { opacity: 0.5 },
  badgeIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  badgeLock: { position: 'absolute', bottom: 0, right: 0, backgroundColor: '#E0E0E0', borderRadius: 8, padding: 2 },
  badgeName: { fontSize: 12, fontWeight: '700', color: colors.text, textAlign: 'center' },
  badgeNameLocked: { color: colors.textMuted },
  badgeDesc: { fontSize: 10, color: colors.textSecondary, textAlign: 'center' },
  clearHistoryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 12, marginBottom: 10 },
  clearHistoryText: { fontSize: 12, fontWeight: '700', color: colors.danger },
  historyCard: { marginBottom: 8, borderRadius: 12 },
  historyRow: { flexDirection: 'row', alignItems: 'center' },
  historyIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  historyName: { fontSize: 14, fontWeight: '700', color: colors.text },
  historyCost: { fontSize: 12, color: colors.textSecondary },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 16 },
  emptyDesc: { fontSize: 13, color: colors.textSecondary, marginTop: 8, textAlign: 'center', paddingHorizontal: 32 },
  modal: { flex: 1, backgroundColor: colors.background, padding: 20 },
  modalHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: 20 },
  modalLabel: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginBottom: 6, textTransform: 'uppercase' },
  modalInput: {
    backgroundColor: colors.card, borderRadius: 12, padding: 14, fontSize: 15, color: colors.text,
    borderWidth: 1, borderColor: colors.border, marginBottom: 16,
  },
});
