import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { saveWebSites } from '../../../services/guardianService';
import { useGuardianStore } from '../../../store/useGuardianStore';
import { colors } from '../../../theme/colors';
import { shadows } from '../../../theme/spacing';
import { webProtectionState } from './webProtectionState';

const MAX_SITES = 50;
type List = 'blocked' | 'allowed';

export function WebProtectionScreen({ route }: any) {
  const { deviceId } = route.params as { deviceId: string };
  const navigation = useNavigation();
  const { t } = useTranslation('family');
  const device = useGuardianStore((s) => s.devices.find((d) => d.id === deviceId));
  const sendCommand = useGuardianStore((s) => s.sendCommand);
  const updateDevice = useGuardianStore((s) => s.updateDevice);
  const [drafts, setDrafts] = useState({ blocked: '', allowed: '' });
  const [saving, setSaving] = useState(false);

  if (!device) return null;

  const on = !!device.webFilterEnabled;
  const state = webProtectionState(device);
  const problem = state === 'stateStopped' || state === 'statePrivateDns';
  const lists = { blocked: device.webBlockedSites ?? [], allowed: device.webAllowedSites ?? [] };

  const save = async (blocked: string[], allowed: string[]) => {
    setSaving(true);
    try {
      const saved = await saveWebSites(deviceId, blocked, allowed);
      updateDevice(deviceId, { webBlockedSites: saved.blockedSites, webAllowedSites: saved.allowedSites });
      return true;
    } catch (e) {
      const invalid = e instanceof Error && e.message.includes('invalid_site');
      Alert.alert(t(`family.screens.webProtection.${invalid ? 'invalid' : 'saveFailed'}`));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const add = async (list: List) => {
    const site = drafts[list].trim();
    if (!site || saving) return;
    if (lists[list].length >= MAX_SITES) {
      Alert.alert(t('family.screens.webProtection.tooMany'));
      return;
    }
    // Adding to one list takes the site out of the other.
    const other = list === 'blocked' ? 'allowed' : 'blocked';
    const next = { ...lists, [list]: [...lists[list], site], [other]: lists[other].filter((s) => s !== site.toLowerCase()) };
    if (await save(next.blocked, next.allowed)) setDrafts((d) => ({ ...d, [list]: '' }));
  };

  const remove = (list: List, site: string) => {
    const next = { ...lists, [list]: lists[list].filter((s) => s !== site) };
    save(next.blocked, next.allowed);
  };

  const section = (list: List) => (
    <View style={[styles.card, shadows.card]}>
      <Text style={styles.cardTitle}>{t(`family.screens.webProtection.${list}Title`)}</Text>
      <Text style={styles.hint}>{t(`family.screens.webProtection.${list}Hint`)}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={drafts[list]}
          onChangeText={(value) => setDrafts((d) => ({ ...d, [list]: value }))}
          onSubmitEditing={() => add(list)}
          placeholder={t('family.screens.webProtection.placeholder')}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={t(`family.screens.webProtection.${list}Title`)}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
        />
        <Pressable accessibilityRole="button" style={styles.addBtn} onPress={() => add(list)} disabled={saving}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.addText}>{t('family.screens.webProtection.add')}</Text>}
        </Pressable>
      </View>
      {lists[list].length === 0 ? (
        <Text style={styles.empty}>{t('family.screens.webProtection.empty')}</Text>
      ) : (
        lists[list].map((site) => (
          <View key={site} style={styles.siteRow}>
            <Text style={styles.site} numberOfLines={1}>{site}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('family.screens.webProtection.remove', { site })}
              onPress={() => remove(list, site)}
              disabled={saving}
              hitSlop={10}
            >
              <Ionicons name="close-circle" size={22} color={colors.textMuted} />
            </Pressable>
          </View>
        ))
      )}
    </View>
  );

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#0F2952', '#1E3A6E']}>
        <SafeAreaView edges={['top']} style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>{t('family.screens.webProtection.title')}</Text>
            <Text style={styles.headerSub}>{device.deviceName}</Text>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.card, shadows.card]}>
          <View style={styles.switchRow}>
            <Text style={[styles.cardTitle, styles.flex]}>{t('family.screens.webProtection.switchLabel')}</Text>
            <Switch
              accessibilityLabel={t('family.screens.webProtection.switchLabel')}
              value={on}
              onValueChange={(value) => { sendCommand(deviceId, value ? 'web_filter_on' : 'web_filter_off'); }}
            />
          </View>
          <Text style={[styles.state, problem && styles.problem, state === 'stateActive' && styles.good]}>
            {t(`family.screens.webProtection.${state}`)}
          </Text>
          <Text style={styles.hint}>
            {t(`family.screens.webProtection.${device.platform === 'ios' ? 'whatIos' : 'whatAndroid'}`)}
          </Text>
        </View>

        {section('blocked')}
        {section('allowed')}

        {device.platform === 'android' && (
          <Pressable
            accessibilityRole="button"
            style={[styles.card, styles.linkRow, shadows.card]}
            onPress={() => (navigation as any).navigate('BlockedSites', { deviceId })}
          >
            <Text style={[styles.cardTitle, styles.flex]}>{t('family.screens.webProtection.attempts')}</Text>
            <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 16 },
  backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.15)' },
  headerText: { flex: 1 },
  headerTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  headerSub: { color: 'rgba(255,255,255,0.75)', fontSize: 13, marginTop: 2 },
  content: { padding: 16, gap: 14, paddingBottom: 120 },
  card: { backgroundColor: colors.surface, borderRadius: 18, padding: 16 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  state: { marginTop: 8, fontSize: 14, fontWeight: '600', color: colors.textSecondary },
  good: { color: '#127A62' },
  problem: { color: colors.danger },
  hint: { marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.textSecondary },
  inputRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  input: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, color: colors.text },
  addBtn: { minHeight: 44, minWidth: 72, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, backgroundColor: colors.primary },
  addText: { color: '#fff', fontWeight: '700' },
  empty: { marginTop: 12, fontSize: 13, color: colors.textMuted },
  siteRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  site: { flex: 1, fontSize: 15, color: colors.text },
  linkRow: { flexDirection: 'row', alignItems: 'center' },
});
