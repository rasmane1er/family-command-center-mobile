import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { colors } from '../../../theme/colors';
import { shadows } from '../../../theme/spacing';
import type { DayOfWeek, ScreenTimeRule } from '../../../types';

const DAYS: DayOfWeek[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const APP_STEPS = [15, 30, 45, 60, 90, 120, 180, 240, 300];

function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** The next value along `steps` in the given direction, from any starting value. */
export function stepValue(steps: number[], current: number, direction: 1 | -1): number {
  if (direction > 0) return steps.find((s) => s > current) ?? steps[steps.length - 1];
  return [...steps].reverse().find((s) => s < current) ?? steps[0];
}

interface Props {
  rule: ScreenTimeRule | undefined;
  platform: string | undefined;
  limitSteps: number[];
  onChange: (updates: Partial<ScreenTimeRule>) => void;
  onAddAppLimit: () => void;
}

function Stepper({ label, value, onStep }: { label: string; value: string; onStep: (direction: 1 | -1) => void }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} −`} style={styles.stepBtn} onPress={() => onStep(-1)}>
        <Ionicons name="remove" size={18} color={colors.primary} />
      </Pressable>
      <Text style={styles.rowValue}>{value}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} +`} style={styles.stepBtn} onPress={() => onStep(1)}>
        <Ionicons name="add" size={18} color={colors.primary} />
      </Pressable>
    </View>
  );
}

export function ScreenTimeExtras({ rule, platform, limitSteps, onChange, onAddAppLimit }: Props) {
  const { t, i18n } = useTranslation('family');
  const everyday = rule?.dailyLimitMinutes ?? 0;
  const byDay = rule?.weekdayLimits ?? {};
  const appLimits = rule?.appLimits ?? [];
  const ios = platform === 'ios';

  // 1 January 2024 was a Monday.
  const dayName = (index: number) =>
    new Date(2024, 0, 1 + index).toLocaleDateString(i18n.language, { weekday: 'long' });

  return (
    <>
      <View style={[styles.card, shadows.card]}>
        <Text style={styles.title}>{t('family.screens.limits.weekdayTitle')}</Text>
        <Text style={styles.hint}>{t('family.screens.limits.weekdayHint')}</Text>
        {DAYS.map((day, index) => {
          const value = byDay[day] ?? everyday;
          return (
            <Stepper
              key={day}
              label={dayName(index)}
              value={value === 0 ? t('family.screens.limits.noLimit') : duration(value)}
              onStep={(direction) => onChange({ weekdayLimits: { ...byDay, [day]: stepValue(limitSteps, value, direction) } })}
            />
          );
        })}
        {Object.keys(byDay).length > 0 && (
          <Pressable accessibilityRole="button" style={styles.link} onPress={() => onChange({ weekdayLimits: {} })}>
            <Text style={styles.linkText}>{t('family.screens.limits.weekdayReset')}</Text>
          </Pressable>
        )}
      </View>

      {!ios && (
        <View style={[styles.card, shadows.card]}>
          <Text style={styles.title}>{t('family.screens.limits.appTitle')}</Text>
          <Text style={styles.hint}>{t('family.screens.limits.appHint')}</Text>
          {appLimits.map((app) => (
            <View key={app.packageName} style={styles.appRow}>
              <View style={styles.flex}>
                <Stepper
                  label={app.label}
                  value={duration(app.minutes)}
                  onStep={(direction) => onChange({
                    appLimits: appLimits.map((a) =>
                      a.packageName === app.packageName ? { ...a, minutes: stepValue(APP_STEPS, a.minutes, direction) } : a),
                  })}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('family.screens.limits.remove', { app: app.label })}
                hitSlop={10}
                onPress={() => onChange({ appLimits: appLimits.filter((a) => a.packageName !== app.packageName) })}
              >
                <Ionicons name="close-circle" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
          ))}
          <Pressable accessibilityRole="button" style={styles.link} onPress={onAddAppLimit}>
            <Text style={styles.linkText}>{t('family.screens.limits.appAdd')}</Text>
          </Pressable>
        </View>
      )}

      <View style={[styles.card, shadows.card]}>
        <View style={styles.row}>
          <Text style={[styles.title, styles.flex]}>
            {t(`family.screens.limits.${ios ? 'installTitle' : 'approveTitle'}`)}
          </Text>
          <Switch
            accessibilityLabel={t(`family.screens.limits.${ios ? 'installTitle' : 'approveTitle'}`)}
            value={!!rule?.approveNewApps}
            onValueChange={(approveNewApps) => onChange({ approveNewApps })}
            trackColor={{ false: colors.border, true: colors.success }}
            thumbColor="#fff"
          />
        </View>
        <Text style={styles.hint}>{t(`family.screens.limits.${ios ? 'installHint' : 'approveHint'}`)}</Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { backgroundColor: colors.surface, borderRadius: 18, padding: 16, marginBottom: 14 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  hint: { marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLabel: { flex: 1, fontSize: 14, color: colors.text, textTransform: 'capitalize' },
  rowValue: { minWidth: 76, textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.text },
  stepBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
});
