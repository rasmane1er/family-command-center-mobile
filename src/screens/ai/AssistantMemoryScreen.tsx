import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { Card } from '../../components/common/Card';
import { apiRequest } from '../../api/client';

interface Memory {
  id: string;
  fact: string;
  createdAt: string;
}

// What the AI assistant keeps on the server about the family, and the daily
// summary opt-out. (AIMemoryScreen is the family's own scrapbook, a different thing.)
export function AssistantMemoryScreen({ navigation }: any) {
  const { t } = useTranslation('ai');
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [memories, setMemories] = useState<Memory[] | null>(null);
  const [digest, setDigest] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [list, preferences] = await Promise.all([
        apiRequest<{ memories: Memory[] }>('/ai/memories'),
        apiRequest<{ morningDigest: boolean }>('/ai/preferences'),
      ]);
      setMemories(list.memories);
      setDigest(preferences.morningDigest);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const forget = (memory: Memory) => {
    Alert.alert(t('assistantMemory.deleteTitle'), memory.fact, [
      { text: t('assistantMemory.cancel'), style: 'cancel' },
      {
        text: t('assistantMemory.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await apiRequest(`/ai/memories/${memory.id}`, { method: 'DELETE' });
            setMemories((list) => list?.filter((m) => m.id !== memory.id) ?? null);
          } catch {
            Alert.alert(t('assistantMemory.deleteError'));
          }
        },
      },
    ]);
  };

  const toggleDigest = async (value: boolean) => {
    setDigest(value);
    try {
      await apiRequest('/ai/preferences', { method: 'PATCH', body: JSON.stringify({ morningDigest: value }) });
    } catch {
      setDigest(!value);
      Alert.alert(t('assistantMemory.digestError'));
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('assistantMemory.back')}
          onPress={() => navigation.goBack()}
          style={styles.iconButton}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>{t('assistantMemory.title')}</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 100 }]}>
        {failed ? (
          <Card style={styles.card}>
            <Text style={{ color: colors.text }}>{t('assistantMemory.loadError')}</Text>
            <Pressable accessibilityRole="button" onPress={load} style={styles.retry}>
              <Text style={[styles.retryText, { color: colors.primary }]}>{t('assistantMemory.retry')}</Text>
            </Pressable>
          </Card>
        ) : memories === null ? (
          <ActivityIndicator style={styles.spinner} color={colors.primary} />
        ) : (
          <>
            <Card style={styles.card}>
              <View style={styles.row}>
                <View style={styles.grow}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>{t('assistantMemory.digestTitle')}</Text>
                  <Text style={[styles.note, { color: colors.textSecondary }]}>{t('assistantMemory.digestDesc')}</Text>
                </View>
                <Switch
                  accessibilityLabel={t('assistantMemory.digestTitle')}
                  value={digest ?? true}
                  onValueChange={toggleDigest}
                />
              </View>
            </Card>

            <Text style={[styles.note, { color: colors.textSecondary }]}>{t('assistantMemory.subtitle')}</Text>

            {memories.length === 0 ? (
              <Card style={styles.card}>
                <Text style={{ color: colors.textSecondary }}>{t('assistantMemory.empty')}</Text>
              </Card>
            ) : (
              memories.map((memory) => (
                <Card key={memory.id} style={styles.card}>
                  <View style={styles.row}>
                    <Text style={[styles.grow, styles.fact, { color: colors.text }]}>{memory.fact}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${t('assistantMemory.delete')}: ${memory.fact}`}
                      onPress={() => forget(memory)}
                      style={styles.iconButton}
                    >
                      <Ionicons name="trash-outline" size={20} color={colors.danger} />
                    </Pressable>
                  </View>
                </Card>
              ))
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingBottom: 8 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 20, fontWeight: '800' },
  content: { padding: 16, gap: 12 },
  card: { padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  cardTitle: { fontSize: 16, fontWeight: '700', marginBottom: 2 },
  note: { fontSize: 13, lineHeight: 18 },
  fact: { fontSize: 15, lineHeight: 21 },
  retry: { paddingTop: 12 },
  retryText: { fontSize: 15, fontWeight: '700' },
  spinner: { marginTop: 40 },
});
