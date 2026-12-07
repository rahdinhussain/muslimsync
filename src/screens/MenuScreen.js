import React from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { LocalizedSafeAreaView as SafeAreaView, LocalizedText as Text } from '../components/LocalizedPrimitives';
import { ScreenIntro } from '../components/ScreenIntro';
import { useTheme } from '../hooks/useTheme';
import { tr } from '../i18n';
import { useAppLocale } from '../context/LocaleContext';

export default function MenuScreen() {
  const { isRTL } = useAppLocale();
  const { colors } = useTheme();
  const navigation = useNavigation();
  const menuItems = [
    ['Books', tr('library.books'), 'library-outline'],
    ['Language', tr('settings.language', { ns: 'common' }), 'language-outline'],
    ['Theme', tr('settings.theme', { ns: 'common' }), 'color-palette-outline'],
    ['Location', tr('settings.location', { ns: 'common' }), 'location-outline'],
    ['PrayerTimeCalculation', tr('settings.prayerCalculation', { ns: 'common' }), 'time-outline'],
    ['About', tr('navigation.about', { ns: 'common' }), 'information-circle-outline'],
    ['HelpSupport', tr('navigation.help', { ns: 'common' }), 'help-circle-outline'],
  ];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.surface }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <ScreenIntro title={tr('navigation.settings', { ns: 'common' })} subtitle={tr('menu.appSettingsAndInformation')} />
          <View style={[styles.menu, { backgroundColor: colors.card, borderColor: colors.borderVisible }]}>
            {menuItems.map(([screen, title, icon], index) => (
              <TouchableOpacity key={screen} accessibilityRole="button" onPress={() => navigation.navigate(screen)}
                style={[styles.row, index > 0 && styles.divider, { borderColor: colors.borderVisible }]}>
                <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
                  <Ionicons name={icon} size={20} color={colors.accent} />
                </View>
                <Text style={[styles.link, { color: colors.text }]}>{title}</Text>
                <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scroll: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 24 },
  content: { alignSelf: 'center', maxWidth: 620, width: '100%', gap: 12 },
  menu: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, paddingHorizontal: 12 },
  row: { flexDirection: 'row', minHeight: 58, alignItems: 'center', paddingVertical: 8, gap: 10 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  iconBox: { width: 35, height: 35, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  link: { flex: 1, fontSize: 16, fontWeight: '700' },
});
