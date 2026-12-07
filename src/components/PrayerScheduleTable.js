import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LocalizedText as Text } from './LocalizedPrimitives';
import { tr, prayerLabel } from '../i18n';
import schedule from '../utils/prayerSchedule.cjs';

const icons = {
  Fajr: 'partly-sunny-outline',
  Dhuhr: 'sunny-outline',
  Asr: 'time-outline',
  Maghrib: 'cloudy-outline',
  Isha: 'moon-outline',
  sunrise: 'partly-sunny-outline',
  zenith: 'sunny-outline',
  sunset: 'cloudy-outline',
};

// Keep both boundaries in their own columns and allow labels to wrap.
export function PrayerScheduleTable({ colors, ranges, clock, current, periods, restricted = false }) {
  const names = restricted ? ['sunrise', 'zenith', 'sunset'].filter(name => periods[name]) : schedule.NAMES;
  const activeSurface = restricted ? colors.cautionSoft : colors.accentSoft;
  const activeInk = restricted ? colors.caution : colors.accent;
  const activeIcon = restricted ? colors.onCaution : colors.onAccent;
  return (
    <View style={[styles.table, { backgroundColor: colors.card, borderColor: colors.borderVisible }]}>
      <View style={styles.row}>
        <Text style={[styles.name, styles.label, { color: colors.textSecondary }]}>{tr(restricted ? 'general.restricted' : 'general.title')}</Text>
        <Text style={[styles.time, styles.label, { color: colors.textSecondary }]}>{tr('general.start')}</Text>
        <Text style={[styles.time, styles.label, { color: colors.textSecondary }]}>{tr('general.end')}</Text>
      </View>
      {names.map(name => {
        const [start, end] = restricted ? periods[name] : [ranges[name].start, ranges[name].end];
        const selected = current === name;
        const label = restricted ? tr('general.' + name) : prayerLabel(name);
        return (
          <View
            key={name}
            testID={`prayer-row-${name}`}
            accessibilityState={selected ? { selected: true } : undefined}
            style={[styles.row, styles.interval, { borderTopColor: colors.borderVisible }, selected && { backgroundColor: activeSurface, borderTopColor: activeSurface }]}
          >
            <View style={[styles.name, styles.nameGroup]}>
              <View style={[styles.icon, { backgroundColor: selected ? activeInk : colors.iconBackground }]}>
                <Ionicons name={icons[name]} size={15} color={selected ? activeIcon : colors.textSecondary} />
              </View>
              <Text style={[styles.value, styles.prayerName, { color: selected ? activeInk : colors.text }, selected && styles.selected]}>{label}</Text>
            </View>
            <Text testID={`prayer-start-${name}`} style={[styles.time, styles.value, { color: selected ? activeInk : colors.text }]}>{clock(start)}</Text>
            <Text testID={`prayer-end-${name}`} style={[styles.time, styles.value, { color: selected ? activeInk : colors.textSecondary }]}>{clock(end)}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  table: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 7 },
  interval: { minHeight: 47, borderTopWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  name: { flex: 1.28, paddingEnd: 5 },
  nameGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  prayerName: { flex: 1 },
  time: { flex: 1, paddingHorizontal: 2, textAlign: 'center', fontVariant: ['tabular-nums'] },
  icon: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, fontWeight: '600' },
  value: { fontSize: 14, fontWeight: '600' },
  selected: { fontWeight: '800' },
});
