import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { useTranslation } from 'react-i18next';
import { fetchLocationHistory, type LocationPoint } from '../../../services/guardianService';
import { useGuardianStore } from '../../../store/useGuardianStore';
import { colors } from '../../../theme/colors';

const ZOOM = { latitudeDelta: 0.01, longitudeDelta: 0.01 };

export function LocationHistoryScreen({ route }: any) {
  const { deviceId } = route.params as { deviceId: string };
  const navigation = useNavigation();
  const { t, i18n } = useTranslation('family');
  const device = useGuardianStore((s) => s.devices.find((d) => d.id === deviceId));
  const [points, setPoints] = useState<LocationPoint[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const map = useRef<MapView>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setPoints((await fetchLocationHistory(deviceId)).points);
    } catch {
      setFailed(true);
    }
  }, [deviceId]);

  useEffect(() => { load(); }, [load]);

  const coordinate = (p: LocationPoint) => ({ latitude: p.lat, longitude: p.lng });
  const show = (p: LocationPoint) => {
    setSelected(p.id);
    map.current?.animateToRegion({ ...coordinate(p), ...ZOOM });
  };
  const when = (p: LocationPoint) =>
    new Date(p.createdAt).toLocaleString(i18n.language, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const current = points?.find((p) => p.id === selected) ?? points?.[0];

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#0F2952', '#1E3A6E']}>
        <SafeAreaView edges={['top']} style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </Pressable>
          <View style={styles.flex}>
            <Text style={styles.headerTitle}>{t('family.screens.locationHistory.title')}</Text>
            <Text style={styles.headerSub}>{device?.deviceName}</Text>
          </View>
        </SafeAreaView>
      </LinearGradient>

      {failed ? (
        <Pressable accessibilityRole="button" style={styles.center} onPress={load}>
          <Text style={styles.message}>{t('family.screens.locationHistory.failed')}</Text>
        </Pressable>
      ) : !points ? (
        <ActivityIndicator style={styles.center} color={colors.primary} />
      ) : !current ? (
        <View style={styles.center}>
          <Text style={styles.message}>{t('family.screens.locationHistory.empty')}</Text>
        </View>
      ) : (
        <>
          <MapView ref={map} provider={PROVIDER_GOOGLE} style={styles.map} initialRegion={{ ...coordinate(current), ...ZOOM }}>
            <Polyline coordinates={points.map(coordinate)} strokeColor={colors.primary} strokeWidth={3} />
            <Marker coordinate={coordinate(current)} title={current.address || when(current)} />
          </MapView>
          <FlatList
            data={points}
            keyExtractor={(p) => p.id}
            style={styles.flex}
            contentContainerStyle={styles.list}
            ListHeaderComponent={<Text style={styles.kept}>{t('family.screens.locationHistory.kept')}</Text>}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" style={[styles.row, item.id === current.id && styles.rowOn]} onPress={() => show(item)}>
                <Ionicons name="location" size={18} color={colors.primary} />
                <View style={styles.flex}>
                  <Text style={styles.address} numberOfLines={2}>
                    {item.address || `${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}`}
                  </Text>
                  <Text style={styles.time}>{when(item)}</Text>
                </View>
              </Pressable>
            )}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 16 },
  backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.15)' },
  headerTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  headerSub: { color: 'rgba(255,255,255,0.75)', fontSize: 13, marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  message: { textAlign: 'center', fontSize: 15, lineHeight: 22, color: colors.textSecondary },
  map: { height: 280 },
  list: { padding: 16, gap: 8, paddingBottom: 120 },
  kept: { fontSize: 12, color: colors.textMuted, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: colors.surface },
  rowOn: { borderWidth: 1.5, borderColor: colors.primary },
  address: { fontSize: 14, color: colors.text },
  time: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
});
