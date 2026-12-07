import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LocalizedText as Text } from './LocalizedPrimitives';
import { useTheme } from '../hooks/useTheme';

export function ScreenIntro({ title, subtitle, subtitleDirection, leading, children, style }) {
  const { colors } = useTheme();
  const { hero } = colors;

  return (
    <View style={[styles.panel, { backgroundColor: hero.background }, style]}>
      <View pointerEvents="none" style={[styles.halo, { borderColor: hero.halo }]} />
      <View pointerEvents="none" style={[styles.halo, styles.innerHalo, { borderColor: hero.halo }]} />
      <View style={styles.content}>
        {leading}
        <View style={styles.copy}>
          <Text accessibilityRole="header" style={[styles.title, { color: hero.text }]}>{title}</Text>
          {subtitle ? <Text textDirection={subtitleDirection} style={[styles.subtitle, { color: hero.muted }]}>{subtitle}</Text> : null}
        </View>
        {children ? <View style={styles.actions}>{children}</View> : null}
      </View>
    </View>
  );
}

export function ScreenIntroAction({ icon, label, onPress, loading = false, disabled = false }) {
  const { colors } = useTheme();
  const { hero } = colors;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }} disabled={disabled || loading}
      onPress={onPress} style={({ pressed }) => [
        styles.button,
        { backgroundColor: hero.chip, borderColor: hero.border, opacity: pressed || disabled ? 0.68 : 1 },
      ]}>
      {loading
        ? <ActivityIndicator size="small" color={hero.text} />
        : <Ionicons name={icon} size={21} color={hero.text} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 620,
    borderRadius: 24,
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingVertical: 17,
  },
  halo: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 1,
    top: -95,
    end: -80,
  },
  innerHalo: { width: 182, height: 182, borderRadius: 91, top: -76, end: -61 },
  content: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800' },
  subtitle: { fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  button: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
