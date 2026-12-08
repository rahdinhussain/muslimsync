import React, { useMemo } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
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
const angleStyle = angle => ({ transform: [{ rotate: angle }] });

export default function QiblaScreen({ navigation }) {
  const { colors } = useTheme();
  const { isRTL } = useAppLocale();
  const { width } = useWindowDimensions();
  const { position, locationFailed, headingStatus, aligned, rotation, refresh } = useQiblaCompass();
  const bearing = position?.bearing;
  const headingAvailable = headingStatus === 'ready' || headingStatus === 'calibrate';
  const dialSize = Math.min(width - 40, 324);
  const [dialRotation, labelRotation] = useMemo(() => [
    rotation.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }),
    rotation.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '-360deg'] }),
  ], [rotation]);
  const uprightLabel = headingAvailable ? labelRotation : '0deg';

  let message;
  if (locationFailed) message = 'errors.getLocation';
  else if (!position) message = 'qibla.calculatingQiblaDirection';
  else if (bearing == null) message = position.distance < 20 ? 'library.atKaaba' : 'library.noBearing';
  else if (headingStatus === 'unavailable') message = 'library.noHeading';
  else if (headingStatus === 'calibrate') message = 'library.calibrate';
  else if (headingStatus === 'waiting') message = 'qibla.startCompass';
  else message = aligned ? 'qibla.facingQibla' : 'qibla.holdYourPhoneFlatAndRotateUntilThe';

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.surface }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenIntro title={tr('qibla.qiblaDirection')}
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
          <Animated.View style={[StyleSheet.absoluteFill,
            angleStyle(headingAvailable ? dialRotation : '0deg')]}>
            {DIAL_TICKS.map(angle => (
              <View key={angle} style={[styles.dialSlot, angleStyle(`${angle}deg`)]}>
                <View style={[styles.tick, angle % 30 === 0 && styles.majorTick,
                  { backgroundColor: angle % 90 === 0 ? colors.accent : colors.borderVisible }]} />
              </View>
            ))}
            {CARDINALS.map((direction, index) => {
              const angle = index * 90;
              return (
                <View key={direction} style={[styles.dialSlot, angleStyle(`${angle}deg`)]}>
                  <Animated.View style={[styles.cardinal, {
                    transform: [{ rotate: uprightLabel }, { rotate: `${-angle}deg` }],
                  }]}>
                    <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>
                      {tr(`qibla.${direction}`)}
                    </Text>
                  </Animated.View>
                </View>
              );
            })}
            {bearing != null && (
              <View style={[styles.dialSlot, angleStyle(`${bearing}deg`)]}>
                <Animated.View style={[styles.marker, {
                  backgroundColor: colors.accent,
                  borderColor: colors.card,
                  transform: [{ rotate: uprightLabel }, { rotate: `${-bearing}deg` }],
                }]}>
                  <MaterialCommunityIcons name="cube-outline" size={19} color={colors.onAccent} />
                </Animated.View>
              </View>
            )}
          </Animated.View>
          {bearing != null && headingAvailable && (
            <View style={[styles.arrow, {
              backgroundColor: aligned ? colors.accent : colors.accentSoft,
            }]}>
              <Ionicons name="arrow-up" size={Math.round(dialSize * 0.19)}
                color={aligned ? colors.onAccent : colors.accent} />
            </View>
          )}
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
        <Pressable accessibilityRole="button" onPress={refresh}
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
  cardinal: { marginTop: 37 },
  marker: {
    width: 34,
    height: 34,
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
