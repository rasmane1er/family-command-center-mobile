import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addMonths, addYears, format, isAfter, isSameDay, isSameMonth, startOfDay, startOfMonth } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { DATE_LOCALES, atNoon, monthGrid } from '../../utils/calendarDates';

interface Props {
  label: string;
  value: Date;
  onChange: (date: Date) => void;
  /** Days after this one can't be picked. */
  maxDate?: Date;
}

// A date picker written in JavaScript, so it reaches installed apps without a
// new build. It opens in place: a pop-up inside a pop-up is unreliable on iOS.
export function DateField({ label, value, onChange, maxDate }: Props) {
  const { colors } = useTheme();
  const { i18n } = useTranslation();
  const locale = DATE_LOCALES[i18n?.language] ?? DATE_LOCALES.en;
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => startOfMonth(value));

  const weekStartsOn = locale.options?.weekStartsOn ?? 0;
  const days = monthGrid(month, weekStartsOn);
  const shown = format(value, 'PPP', { locale });

  const toggle = () => {
    if (!open) setMonth(startOfMonth(value));
    setOpen(!open);
  };

  const arrow = (icon: any, name: string, next: Date) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={() => setMonth(next)} hitSlop={6} style={styles.arrow}>
      <Ionicons name={icon} size={18} color={colors.textSecondary} />
    </Pressable>
  );

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}`}
        accessibilityState={{ expanded: open }}
        onPress={toggle}
        style={[styles.field, { borderColor: colors.border, backgroundColor: colors.card }]}
      >
        <Ionicons name="calendar-outline" size={18} color={colors.textSecondary} />
        <Text style={[styles.value, { color: colors.text }]}>{shown}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
      </Pressable>

      {open && (
        <View style={[styles.calendar, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <View style={styles.header}>
            {arrow('play-back', 'Previous year', addYears(month, -1))}
            {arrow('chevron-back', 'Previous month', addMonths(month, -1))}
            <Text style={[styles.month, { color: colors.text }]}>{format(month, 'LLLL yyyy', { locale })}</Text>
            {arrow('chevron-forward', 'Next month', addMonths(month, 1))}
            {arrow('play-forward', 'Next year', addYears(month, 1))}
          </View>
          <View style={styles.grid}>
            {days.slice(0, 7).map((day) => (
              <Text key={`head-${day.getDay()}`} style={[styles.weekday, { color: colors.textMuted }]}>
                {format(day, 'EEEEEE', { locale })}
              </Text>
            ))}
            {days.map((day) => {
              if (!isSameMonth(day, month)) return <View key={day.toISOString()} style={styles.cell} />;
              const selected = isSameDay(day, value);
              const disabled = !!maxDate && isAfter(startOfDay(day), startOfDay(maxDate));
              return (
                <Pressable
                  key={day.toISOString()}
                  accessibilityRole="button"
                  accessibilityLabel={format(day, 'PPP', { locale })}
                  accessibilityState={{ selected, disabled }}
                  disabled={disabled}
                  onPress={() => { onChange(atNoon(day)); setOpen(false); }}
                  style={styles.cell}
                >
                  <View style={[styles.day, selected && { backgroundColor: colors.primary }]}>
                    <Text style={[styles.dayText, { color: selected ? '#fff' : disabled ? colors.textMuted : colors.text }, disabled && styles.disabled]}>
                      {day.getDate()}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 16 },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 },
  value: { flex: 1, fontSize: 15 },
  calendar: { borderWidth: 1, borderRadius: 14, padding: 8, marginTop: 8 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  arrow: { padding: 8 },
  month: { flex: 1, textAlign: 'center', fontSize: 14, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 11, fontWeight: '700', paddingVertical: 4 },
  cell: { width: `${100 / 7}%`, height: 38, alignItems: 'center', justifyContent: 'center' },
  day: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 14 },
  disabled: { opacity: 0.4 },
});
