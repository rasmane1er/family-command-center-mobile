import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Modal, TextInput, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format, isSameMonth } from 'date-fns';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme/ThemeContext';
import { useFinanceStore } from '../../store/useFinanceStore';
import { useAuthStore } from '../../store/useAuthStore';
import { usePlaidStore } from '../../store/usePlaidStore';
import { generateId } from '../../utils/generateId';
import { atNoon } from '../../utils/calendarDates';
import { DateField } from '../common/DateField';
import { KeyboardSafeView } from '../common/KeyboardSafeView';

const OTHER = 'Other';

interface Props {
  visible: boolean;
  onClose: () => void;
}

export function AddExpenseModal({ visible, onClose }: Props) {
  const { colors } = useTheme();
  const budgets = useFinanceStore((s) => s.budgets);
  const addTransaction = useFinanceStore((s) => s.addTransaction);
  const fetchBudgets = useFinanceStore((s) => s.fetchBudgets);
  const bankLinked = usePlaidStore((s) => s.isConnected);

  const [amount, setAmount] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [otherName, setOtherName] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(() => atNoon(new Date()));
  const [saving, setSaving] = useState(false);

  // A fresh form each time it opens.
  useEffect(() => {
    if (!visible) return;
    setAmount(''); setPicked(null); setOtherName(''); setNote(''); setDate(atNoon(new Date())); setSaving(false);
  }, [visible]);

  const names = [...new Set(budgets.map((b) => b.category))].filter((name) => name !== OTHER);
  const typing = names.length === 0 || picked === OTHER;
  const category = (typing ? otherName : picked ?? '').trim();
  // A comma is the decimal point in many countries, unless there is a dot too.
  const value = Number(amount.includes('.') ? amount.replace(/,/g, '') : amount.replace(',', '.'));
  const ready = value > 0 && !!category && !saving;

  const save = async () => {
    if (!ready) return;
    setSaving(true);
    const saved = await addTransaction({
      id: generateId(),
      familyId: useAuthStore.getState().familyId ?? '',
      amount: value,
      type: 'expense',
      category,
      description: note.trim() || category,
      date: date.toISOString(),
      isRecurring: false,
      createdAt: new Date().toISOString(),
    });
    if (!saved) {
      setSaving(false);
      Alert.alert('Could not save the expense', 'Check your connection and try again.');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onClose();
    fetchBudgets().catch(() => {});
    if (!isSameMonth(date, new Date())) {
      Alert.alert('Expense saved', `It counts toward ${format(date, 'MMMM yyyy')}, so this month's totals don't change.`);
    }
  };

  const s = makeStyles(colors);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardSafeView>
        <View style={s.overlay}>
          <ScrollView style={s.sheet} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <View style={s.header}>
              <Text style={s.title}>Add Expense</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            </View>

            <Text style={s.label}>Amount ($)</Text>
            <TextInput accessibilityLabel="Amount" style={s.input} value={amount} onChangeText={setAmount} placeholder="0.00" placeholderTextColor={colors.textMuted} keyboardType="decimal-pad" />

            <Text style={s.label}>Budget</Text>
            {names.length > 0 && (
              <View style={s.chips}>
                {[...names, OTHER].map((name) => (
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: picked === name }} key={name} onPress={() => setPicked(name)} style={[s.chip, picked === name && s.chipActive]}>
                    <Text style={[s.chipText, picked === name && s.chipTextActive]}>{name}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {typing && (
              <TextInput accessibilityLabel="Category" style={s.input} value={otherName} onChangeText={setOtherName} placeholder="e.g. Groceries" placeholderTextColor={colors.textMuted} />
            )}

            <Text style={s.label}>What was it? (optional)</Text>
            <TextInput accessibilityLabel="Description" style={s.input} value={note} onChangeText={setNote} placeholder="e.g. Weekly shop" placeholderTextColor={colors.textMuted} />

            <DateField label="Date" value={date} onChange={setDate} maxDate={new Date()} />

            {bankLinked && (
              <Text style={s.hint}>Card payments from your linked bank are already counted. Add cash and other payments here.</Text>
            )}

            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} onPress={save} disabled={!ready} style={[s.submit, !ready && s.submitDisabled]}>
              <Ionicons name="add-circle" size={18} color="#fff" />
              <Text style={s.submitText}>{saving ? 'Saving…' : 'Save Expense'}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardSafeView>
    </Modal>
  );
}

function makeStyles(colors: any) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '90%', flexGrow: 0 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
    title: { fontSize: 20, fontWeight: '800', color: colors.text },
    label: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
    input: { borderWidth: 1.5, borderColor: colors.border, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, fontSize: 15, color: colors.text, marginBottom: 16 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
    chip: { borderWidth: 1.5, borderColor: colors.border, borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14 },
    chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    chipText: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
    chipTextActive: { color: '#fff' },
    hint: { fontSize: 12, color: colors.textSecondary, marginBottom: 14, lineHeight: 17 },
    submit: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.success, borderRadius: 14, paddingVertical: 14 },
    submitDisabled: { opacity: 0.45 },
    submitText: { fontSize: 15, fontWeight: '700', color: '#fff' },
  });
}
