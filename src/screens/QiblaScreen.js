import React, { memo } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ScreenIntro, ScreenIntroAction } from '../components/ScreenIntro';
import {
  LocalizedSafeAreaView as SafeAreaView,
  LocalizedText as Text,
} from '../components/LocalizedPrimitives';
import { useAppLocale } from '../context/LocaleContext';
import { useQiblaCompass } from '../hooks/useQiblaCompass';
import { useTheme } from '../hooks/useTheme';
import { formatNumber, tr } from '../i18n';

const DIAL_TICKS = Array.from({ length: 36 }, (_, index) => index * 10);
const CARDINALS = ['n', 'e', 's', 'w'];
const angleStyle = angle => ({ transform: [{ rotate: `${angle}deg` }] });
const pointOnDial = (angle, center, radius) => {
  const radians = angle * Math.PI / 180;
  return {
    left: center + radius * Math.sin(radians),
    top: center - radius * Math.cos(radians),
  };
};

const DialTicks = memo(function DialTicks({ accent, border }) {
  return DIAL_TICKS.map(angle => (
    <View key={angle} style={[styles.dialSlot, angleStyle(angle)]}>
      <View style={[styles.tick, angle % 30 === 0 && styles.majorTick,
        { backgroundColor: angle % 90 === 0 ? accent : border }]} />
    </View>
  ));
});

export default function QiblaScreen({ navigation }) {
  const { colors } = useTheme();
  const { isRTL } = useAppLocale();
  const { width } = useWindowDimensions();
  const { position, locationFailed, status, aligned, heading, refreshLocation } = useQiblaCompass();
  const bearing = position?.bearing;
  const dialHeading = heading ?? 0;
  const dialSize = Math.min(Math.max(width - 40, 180), 324);
  const dialCenter = dialSize / 2 - styles.dial.borderWidth;
  const onDial = (angle, radius) => pointOnDial(angle - dialHeading, dialCenter, radius);

  let message;
  if (locationFailed) message = 'errors.getLocation';
  else if (!position) message = 'qibla.calculatingQiblaDirection';
  else if (bearing == null) message = position.distance < 20 ? 'library.atKaaba' : 'library.noBearing';
  else if (status === 'unavailable') message = 'library.noHeading';
  else if (status === 'calibrate') message = 'library.calibrate';
  else if (status === 'waiting') message = 'qibla.startCompass';
  else message = aligned ? 'qibla.facingQibla' : 'qibla.holdYourPhoneFlatAndRotateUntilThe';

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.surface }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenIntro title={tr('qibla.qiblaDirection')} subtitle={position?.label}
          leading={<ScreenIntroAction icon={isRTL ? 'chevron-forward' : 'chevron-back'}
            label={tr('library.back')} onPress={() => navigation.goBack()} />} />

        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.dial, {
            width: dialSize,
            height: dialSize,
            borderRadius: dialSize / 2,
            backgroundColor: colors.card,
            borderColor: aligned ? colors.accent : colors.borderVisible,
          }]}>
          <View style={[StyleSheet.absoluteFill, angleStyle(-dialHeading)]}>
            <DialTicks accent={colors.accent} border={colors.borderVisible} />
          </View>
          {CARDINALS.map((direction, index) => (
            <View key={direction} style={[styles.cardinal, onDial(index * 90, dialCenter - 44)]}>
              <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>
                {tr(`qibla.${direction}`)}
              </Text>
            </View>
          ))}
          {bearing != null && (
            <View testID="qibla-marker" style={[styles.marker, onDial(bearing, dialCenter - 17), {
              backgroundColor: colors.accent,
              borderColor: colors.card,
            }]}>
              <Ionicons name="cube-outline" size={19} color={colors.onAccent} />
            </View>
          )}
          <View testID="qibla-arrow" style={[styles.arrow, {
            backgroundColor: aligned ? colors.accent : colors.accentSoft,
          }]}>
            <Ionicons name="arrow-up" size={Math.round(dialSize * 0.19)}
              color={aligned ? colors.onAccent : colors.accent} />
          </View>
        </View>

        {bearing != null && (
          <Text style={[styles.bearing, { color: colors.accent }]}>
            {tr('library.bearing', { angle: formatNumber(Math.round(bearing) % 360) })}
          </Text>
        )}
        <Text accessibilityLiveRegion="polite"
          style={[styles.status, { color: aligned ? colors.accent : colors.textSecondary }]}>
          {tr(message)}
        </Text>
        <Pressable accessibilityRole="button" onPress={refreshLocation}
          style={[styles.refresh, { backgroundColor: colors.cardSecondary }]}>
          <Ionicons name="refresh" size={18} color={colors.text} />
          <Text style={{ color: colors.text }}>{tr('qibla.refreshLocation')}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, gap: 16, alignItems: 'center' },
  dial: {
    direction: 'ltr',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    marginTop: 8,
  },
  dialSlot: { ...StyleSheet.absoluteFillObject, alignItems: 'center' },
  tick: { width: 1, height: 6, borderRadius: 2, marginTop: 12 },
  majorTick: { width: 2, height: 12 },
  cardinal: {
    position: 'absolute',
    width: 24,
    height: 24,
    marginLeft: -12,
    marginTop: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marker: {
    position: 'absolute',
    width: 34,
    height: 34,
    marginLeft: -17,
    marginTop: -17,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrow: { borderRadius: 52, padding: 15 },
  bearing: { fontSize: 25, fontWeight: '700', textAlign: 'center' },
  status: { maxWidth: 380, textAlign: 'center', lineHeight: 23 },
  refresh: {
    padding: 12,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
