import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Modal, Alert, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { differenceInDays } from 'date-fns';
import * as Haptics from 'expo-haptics';
import { PremiumHeader } from '../../components/common/PremiumHeader';
import { useTheme } from '../../theme/ThemeContext';
import { shadows } from '../../theme/spacing';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { useOperationsStore } from '../../store/useOperationsStore';
import { useShoppingStore } from '../../store/useShoppingStore';
import { useFamilyStore } from '../../store/useFamilyStore';
import { useAuthStore } from '../../store/useAuthStore';
import type { PantryItem } from '../../types';
import { CollapsibleHeader } from '../../components/common/CollapsibleHeader';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { PANTRY_CATEGORIES, PANTRY_CATEGORY_ICONS } from '../../constants/pantry';

import { generateId } from '../../utils/generateId';
import { KeyboardSafeView } from '../../components/common/KeyboardSafeView';

const CATEGORIES = ['All', ...PANTRY_CATEGORIES];

const categoryIcons = PANTRY_CATEGORY_ICONS;

export function PantryScreen({ navigation }: any) {
  const { t } = useTranslation('ops');
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [showModal, setShowModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Produce');
  const [newQuantity, setNewQuantity] = useState('1');
  const [newUnit, setNewUnit] = useState('pcs');
  const [newLocation, setNewLocation] = useState('Pantry');
  const [newExpiryDate, setNewExpiryDate] = useState('');
  const [newMinQuantity, setNewMinQuantity] = useState('');

  const { pantryItems, updatePantryItem, addPantryItem, addPantryItemsBulk, deletePantryItem, fetchFromServer } = useOperationsStore();
  const { addItem: addShoppingItem } = useShoppingStore();
  const familyId = useAuthStore.getState().familyId ?? '';

  useEffect(() => {
    fetchFromServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAdd = () => {
    if (!newName.trim()) return;
    const item: PantryItem = {
      id: generateId(),
      familyId,
      name: newName.trim(),
      category: newCategory,
      quantity: parseInt(newQuantity, 10) || 1,
      unit: newUnit.trim() || 'pcs',
      location: newLocation.trim() || 'Pantry',
      expiryDate: newExpiryDate.trim() || undefined,
      minQuantity: newMinQuantity ? parseFloat(newMinQuantity) : undefined,
      updatedAt: new Date().toISOString(),
    };
    addPantryItem(item);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setNewName(''); setNewCategory('Produce'); setNewQuantity('1');
    setNewUnit('pcs'); setNewLocation('Pantry');
    setNewExpiryDate(''); setNewMinQuantity('');
    setShowModal(false);
  };

  const handleAutoRestock = () => {
    const lowItems = pantryItems.filter((i) => i.minQuantity !== undefined && i.quantity <= i.minQuantity);
    if (lowItems.length === 0) {
      Alert.alert('All Stocked', 'No items are below minimum quantity.');
      return;
    }
    lowItems.forEach((item) => {
      addShoppingItem({
        name: item.name,
        category: 'pantry',
        quantity: 1,
        unit: item.unit,
      });
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert('Auto-Restock', `Added ${lowItems.length} low-stock item(s) to your shopping list.`);
  };

  const handleQuantityUpdate = (item: PantryItem, newQty: number) => {
    updatePantryItem(item.id, { quantity: newQty });
    if (newQty === 0) {
      addShoppingItem({
        name: item.name,
        category: 'pantry',
        quantity: 1,
        unit: item.unit,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  };

  const handleDelete = (id: string, name: string) => {
    Alert.alert('Remove Item', `Remove "${name}" from pantry?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { deletePantryItem(id); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } },
    ]);
  };

  const filtered = useMemo(() => pantryItems.filter((item) => {
    const matchSearch = item.name.toLowerCase().includes(search.toLowerCase());
    const matchCat = category === 'All' || item.category === category;
    return matchSearch && matchCat;
  }), [pantryItems, search, category]);

  const getExpiryStatus = (expiryDate?: string): { label: string; variant: 'success' | 'warning' | 'danger' | 'neutral' } => {
    if (!expiryDate) return { label: 'No expiry', variant: 'neutral' };
    const days = differenceInDays(new Date(expiryDate), new Date());
    if (days < 0) return { label: 'Expired', variant: 'danger' };
    if (days <= 3) return { label: `${days}d left`, variant: 'danger' };
    if (days <= 7) return { label: `${days}d left`, variant: 'warning' };
    return { label: `${days}d left`, variant: 'success' };
  };

  const lowStock = useMemo(
    () => pantryItems.filter((i) => i.minQuantity && i.quantity <= i.minQuantity).length,
    [pantryItems]
  );
  const expiring = useMemo(() => pantryItems.filter((i) => {
    if (!i.expiryDate) return false;
    // "Expiring soon" is distinct from already-expired (see getExpiryStatus
    // above, which already treats them as separate states) — without the
    // days >= 0 bound this silently counted expired items too, disagreeing
    // with both its own per-item badges and OperationsDashboardScreen's count.
    const days = differenceInDays(new Date(i.expiryDate), new Date());
    return days <= 3 && days >= 0;
  }).length, [pantryItems]);

  const s = makeStyles(colors);

  const screenHeader = (
        <PremiumHeader
          title={t('ops.pantry')}
          colors={['#27AE60', '#1ABC9C']}
          // Pantry isn't the Operations tab's root screen — if it's reached
          // via a direct cross-tab jump (e.g. the AI Assistant header's
          // "pantry" shortcut) before that tab has ever been opened, there's
          // no dashboard underneath it yet to pop back to.
          onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('OperationsDashboard'))}
          rightAction={
            <View style={s.headerActions}>
              <Pressable accessibilityRole="button" onPress={handleAutoRestock} style={s.actionBtn}><Ionicons name="cart-outline" size={22} color="#fff" /></Pressable>
              <Pressable accessibilityRole="button" onPress={() => navigation.navigate('ScanItem')} style={s.actionBtn}><Ionicons name="barcode-outline" size={22} color="#fff" /></Pressable>
              <Pressable accessibilityRole="button" onPress={() => setShowModal(true)} style={s.actionBtn}><Ionicons name="add" size={24} color="#fff" /></Pressable>
            </View>
          }
        >
          <View style={s.alertRow}>
            {lowStock > 0 && (
              <View style={s.alertChip}>
                <Ionicons name="warning" size={14} color={colors.warning} />
                <Text style={s.alertText}>{lowStock} low stock</Text>
              </View>
            )}
            {expiring > 0 && (
              <View style={[s.alertChip, { backgroundColor: 'rgba(231,76,60,0.25)' }]}>
                <Ionicons name="time" size={14} color={colors.danger} />
                <Text style={[s.alertText, { color: colors.danger }]}>{expiring} expiring soon</Text>
              </View>
            )}
            <Text style={s.pantryCount}>{pantryItems.length} items</Text>
          </View>

          <View style={s.searchBar}>
            <Ionicons name="search-outline" size={18} color="rgba(255,255,255,0.7)" />
            <TextInput accessibilityLabel="Search pantry..."
              style={s.searchInput}
              placeholder="Search pantry..."
              placeholderTextColor="rgba(255,255,255,0.5)"
              value={search}
              onChangeText={setSearch}
            />
          </View>

      <View style={s.categoryBar}>
        {CATEGORIES.map((cat) => (
          <Pressable accessibilityRole="button" key={cat} onPress={() => setCategory(cat)} style={[s.catChip, category === cat && s.catChipActive]}>
            <Text style={[s.catText, category === cat && s.catTextActive]}>{cat}</Text>
          </Pressable>
        ))}
      </View>

        </PremiumHeader>
  );
  const screenCompact = (
    <LinearGradient
      colors={['#27AE60', '#1ABC9C']}
      start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={{ paddingTop: insets.top, paddingBottom: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
    >
      <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={{ padding: 8, marginRight: 4, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 20 }}>
        <Ionicons name="arrow-back" size={22} color="#fff" />
      </Pressable>
      <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800', letterSpacing: -0.3 }}>Pantry</Text>
      <View />
    </LinearGradient>
  );

  return (
    <View style={s.container}>

      <CollapsibleHeader fullHeader={screenHeader} compactHeader={screenCompact}>
        {({ onScroll, onScrollEndDrag, onMomentumScrollEnd, scrollEventThrottle, contentPaddingTop }) => (
          <ScrollView
            contentContainerStyle={[s.content, { paddingBottom: 100, paddingTop: contentPaddingTop }]}
            onScroll={onScroll}
            onScrollEndDrag={onScrollEndDrag}
            onMomentumScrollEnd={onMomentumScrollEnd}
            scrollEventThrottle={scrollEventThrottle}
          >
        {filtered.map((item) => {
          const expiry = getExpiryStatus(item.expiryDate);
          const isLowStock = item.minQuantity !== undefined && item.quantity <= item.minQuantity;
          return (
            <Card key={item.id} style={s.itemCard} variant="elevated">
              <View style={s.itemRow}>
                <View style={[s.itemIcon, { backgroundColor: isLowStock ? colors.warningLight : '#E8F8F7' }]}>
                  <Ionicons name={(categoryIcons[item.category] || 'nutrition') as any} size={22} color={isLowStock ? colors.warning : '#27AE60'} />
                </View>
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <View style={s.itemHeader}>
                    <Text style={s.itemName}>{item.name}</Text>
                    <Badge label={expiry.label} variant={expiry.variant} size="sm" />
                  </View>
                  <Text style={s.itemCategory}>{item.category} • {item.location || 'Pantry'}</Text>
                  <View style={s.itemQuantityRow}>
                    <Pressable accessibilityRole="button" onPress={() => handleQuantityUpdate(item, Math.max(0, item.quantity - 1))} style={s.qtyBtn}>
                      <Ionicons name="remove" size={16} color={colors.primary} />
                    </Pressable>
                    <Text style={s.itemQuantity}>{item.quantity} {item.unit}</Text>
                    <Pressable accessibilityRole="button" onPress={() => handleQuantityUpdate(item, item.quantity + 1)} style={s.qtyBtn}>
                      <Ionicons name="add" size={16} color={colors.primary} />
                    </Pressable>
                    {isLowStock && <Badge label="Low" variant="warning" size="sm" style={{ marginLeft: 8 }} />}
                    <Pressable accessibilityRole="button" onPress={() => handleDelete(item.id, item.name)} style={s.deleteBtn}>
                      <Ionicons name="trash-outline" size={14} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>
              </View>
            </Card>
          );
        })}

        {filtered.length === 0 && (
          <View style={s.emptyState}>
            <Ionicons name="nutrition-outline" size={60} color={colors.textMuted} />
            <Text style={s.emptyTitle}>No items found</Text>
          </View>
        )}
          </ScrollView>
        )}
      </CollapsibleHeader>

      <Modal visible={showModal} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowModal(false)}>
        <KeyboardSafeView>
          <ScrollView style={s.modal} contentContainerStyle={{ paddingBottom: 40 }}>
            <View style={s.modalHandle} />
            <Text style={s.modalTitle}>Add Pantry Item</Text>

            <Text style={s.modalLabel}>Item Name *</Text>
            <TextInput accessibilityLabel="e.g. Olive Oil" style={s.modalInput} placeholder="e.g. Olive Oil" value={newName} onChangeText={setNewName} placeholderTextColor={colors.textMuted} autoFocus />

            <View style={s.rowInputs}>
              <View style={{ flex: 1 }}>
                <Text style={s.modalLabel}>Quantity</Text>
                <TextInput accessibilityLabel="1" style={s.modalInput} placeholder="1" value={newQuantity} onChangeText={setNewQuantity} keyboardType="numeric" placeholderTextColor={colors.textMuted} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={s.modalLabel}>Unit</Text>
                <TextInput accessibilityLabel="pcs / lbs / oz" style={s.modalInput} placeholder="pcs / lbs / oz" value={newUnit} onChangeText={setNewUnit} placeholderTextColor={colors.textMuted} />
              </View>
            </View>

            <Text style={s.modalLabel}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                <Pressable accessibilityRole="button" key={cat} onPress={() => setNewCategory(cat)} style={[s.catChip, newCategory === cat && s.catChipActive]}>
                  <Text style={[s.catText, newCategory === cat && s.catTextActive]}>{cat}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={s.modalLabel}>Storage Location</Text>
            <TextInput accessibilityLabel="e.g. Pantry, Fridge, Freezer" style={s.modalInput} placeholder="e.g. Pantry, Fridge, Freezer" value={newLocation} onChangeText={setNewLocation} placeholderTextColor={colors.textMuted} />

            <Text style={s.modalLabel}>Expiry Date (YYYY-MM-DD)</Text>
            <TextInput accessibilityLabel="e.g. 2026-08-01" style={s.modalInput} placeholder="e.g. 2026-08-01" value={newExpiryDate} onChangeText={setNewExpiryDate} placeholderTextColor={colors.textMuted} />

            <Text style={s.modalLabel}>Min Quantity (for restock alert)</Text>
            <TextInput accessibilityLabel="e.g. 1" style={[s.modalInput, { marginBottom: 24 }]} placeholder="e.g. 1" value={newMinQuantity} onChangeText={setNewMinQuantity} keyboardType="numeric" placeholderTextColor={colors.textMuted} />

            <Button title="Add Item" onPress={handleAdd} fullWidth size="lg" disabled={!newName.trim()} />
            <Button title="Cancel" onPress={() => setShowModal(false)} variant="ghost" fullWidth style={{ marginTop: 8 }} />
          </ScrollView>
        </KeyboardSafeView>
      </Modal>
    </View>
  );
}

function makeStyles(colors: any) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    headerActions: { flexDirection: 'row', gap: 8 },
    actionBtn: { width: 38, height: 38, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
    alertRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
    alertChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(243,156,18,0.25)', borderRadius: 20, paddingVertical: 4, paddingHorizontal: 10 },
    alertText: { fontSize: 12, color: colors.warning, fontWeight: '600' },
    pantryCount: { marginLeft: 'auto' as any, fontSize: 12, color: 'rgba(255,255,255,0.7)' },
    searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 12, paddingHorizontal: 12, gap: 8 },
    searchInput: { flex: 1, paddingVertical: 12, fontSize: 15, color: '#fff' },
    categoryBar: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, paddingVertical: 8, gap: 8, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border },
    catChip: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5, borderColor: 'transparent' },
    catChipActive: { borderColor: colors.success, backgroundColor: '#D5F5E3' },
    catText: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
    catTextActive: { color: colors.success },
    content: { padding: 16 },
    itemCard: { marginBottom: 10, borderRadius: 14 },
    itemRow: { flexDirection: 'row', alignItems: 'center' },
    itemIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 },
    itemName: { fontSize: 16, fontWeight: '700', color: colors.text, flex: 1 },
    itemCategory: { fontSize: 12, color: colors.textSecondary, marginBottom: 8 },
    itemQuantityRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    qtyBtn: { width: 28, height: 28, borderRadius: 8, backgroundColor: '#E8EEF9', alignItems: 'center', justifyContent: 'center' },
    itemQuantity: { fontSize: 15, fontWeight: '700', color: colors.text, minWidth: 60, textAlign: 'center' },
    emptyState: { alignItems: 'center', paddingVertical: 60 },
    emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 16 },
    deleteBtn: { marginLeft: 4, padding: 4 },
    modal: { flex: 1, padding: 24, backgroundColor: colors.background },
    modalHandle: { width: 40, height: 4, backgroundColor: colors.border, borderRadius: 2, alignSelf: 'center', marginBottom: 24 },
    modalTitle: { fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: 20 },
    modalLabel: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
    modalInput: { backgroundColor: colors.card, borderRadius: 12, padding: 14, fontSize: 16, color: colors.text, borderWidth: 1.5, borderColor: colors.border, marginBottom: 16, ...shadows.sm },
    rowInputs: { flexDirection: 'row' },
  });
}
