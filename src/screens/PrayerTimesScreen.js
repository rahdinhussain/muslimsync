import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LocalizedSafeAreaView as SafeAreaView, LocalizedText as Text } from '../components/LocalizedPrimitives';
import { OfflineButton } from '../components/OfflineButton';
import { PrayerScheduleTable } from '../components/PrayerScheduleTable';
import { useAppLocale } from '../context/LocaleContext';
import { useTheme } from '../hooks/useTheme';
import { formatDate, prayerLabel, tr } from '../i18n';
import { readMonth, savePrayerMonth } from '../utils/offlineContent';
import { CACHE, currentPrayerPlace, placeKey, readMadhhab, readMethod } from '../utils/prayerPreferences';
import schedule from '../utils/prayerSchedule.cjs';

const light = {
  surface: '#F2F6F3', card: '#FFFFFF', text: '#172B24', muted: '#4D6258', line: '#CBDBD2',
  tile: '#EAF2ED', accent: '#0C5F49', accentSoft: '#D8F2E7', activeIcon: '#FFFFFF',
  caution: '#794313', cautionSoft: '#FFF0D7',
};
const dark = {
  surface: '#101916', card: '#1A2822', text: '#F0F7F2', muted: '#B2C9BC', line: '#354E42',
  tile: '#233A30', accent: '#A6E5CC', accentSoft: '#254A3D', activeIcon: '#1B2A22',
  caution: '#FFE0A8', cautionSoft: '#493622',
};
const hero = { background: '#0F382C', text: '#FAFFFC', muted: '#C2DED0', gold: '#FFE5AE', line: '#416457' };

const quickActions = [
  { title: 'library.books', icon: 'library-outline', screen: 'Settings', params: { screen: 'Books', initial: false } },
  { title: 'prayerTimes.readQuran', icon: 'book-outline', screen: 'Quran' },
  { title: 'navigation.dhikr', namespace: 'common', icon: 'heart-outline', screen: 'Dhikr' },
  { title: 'prayerTimes.qibla', icon: 'compass-outline', screen: 'Qibla' },
  { title: 'navigation.duas', namespace: 'common', icon: 'hand-left-outline', screen: 'Dua' },
  { title: 'mosqueFinder.findMosques', icon: 'location-outline', screen: 'Mosques' },
];

export default function PrayerTimesScreen() {
  const { locale, isRTL } = useAppLocale();
  const navigation = useNavigation();
  const { isDark } = useTheme();
  const focused = useIsFocused();
  const [revision, setRevision] = useState(0);
  const [refreshRequest, setRefreshRequest] = useState(0);
  const lastHandledRefresh = useRef(0);
  const [settings, setSettings] = useState(null);
  const [chosenDay, setChosenDay] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [windowData, setWindowData] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [savedMonth,setSavedMonth]=useState('');
  const [pending, setPending] = useState(true);
  const place = settings?.place;
  const method = settings?.method;
  const madhhab = settings?.madhhab;
  const key = place ? placeKey(place, method, madhhab) : null;
  const matching = key && windowData?.key === key ? windowData : null;
  const today = schedule.dateAt(now, matching && Object.values(matching.days)[0]);
  const day = chosenDay || today;
  const tomorrow = schedule.offsetDay(day, 1);
  const yesterday = schedule.offsetDay(day, -1);
  const selectedDate = new Date(day + 'T12:00:00');
  const entry = matching?.days[day];
  const validDay = entry?.date === day ? entry : null;
  const ranges = schedule.windows(validDay, matching?.days[tomorrow]);
  const night = schedule.nightMarkers(validDay, matching?.days[tomorrow]);
  const periods = validDay ? schedule.solarPeriods(validDay) : {};
  const clock = t => schedule.clock(t, validDay, locale, matching?.days[tomorrow]);
  const isToday = day === today;
  const active = isToday ? schedule.activePrayers(validDay, matching?.days[tomorrow], now, matching?.days[yesterday]) : {};
  const currentWindow = active.currentWindow;
  const nextPrayer = active.next;
  const hasRestrictions = Object.keys(periods).length > 0;
  const cityName = place?.label || place?.city;
  const palette = isDark ? dark : light;
  const refresh = () => setRevision(value => value + 1);
  const reloadTimes = () => {
    setRefreshRequest(value => value + 1);
    refresh();
  };
  const openLocation = () => navigation.navigate('Location');

  useEffect(() => {
    if (!focused) return;
    let active = true;
    Promise.all([currentPrayerPlace(), readMethod(), readMadhhab()]).then(([place, method, madhhab]) => {
      if (active) setSettings({ place, method, madhhab });
    }).catch(() => { if (active) setSettings({ place: null }); });
    return () => { active = false; };
  }, [focused, revision]);

  useEffect(() => {
    if (!focused) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 15000);
    const listener = AppState.addEventListener('change', status => {
      if (status === 'active') { setNow(Date.now()); refresh(); }
    });
    return () => { clearInterval(tick); listener.remove(); };
  }, [focused]);

  useEffect(() => {
    if (!focused || !key) return;
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    setPending(true);
    async function load() {
      let cached;
      try { cached = JSON.parse(await AsyncStorage.getItem(CACHE)); } catch {}
      if (!active) return;
      const days = cached?.key === key ? { ...cached.days } : {};
      const publish = offline => {
        if (active) setWindowData({ key, days: { ...days }, offline });
      };
      const dates = [day, tomorrow, yesterday];
      const months = [...new Set(dates.map(date => date.slice(0, 7)))];
      const downloaded = await Promise.all(months.map(month => readMonth(key, month + '-01').catch(() => null)));
      if (!active) return;
      setSavedMonth(downloaded[0] ? key + months[0] : '');
      for (const date of dates) {
        const saved = downloaded[months.indexOf(date.slice(0, 7))]?.[date] || downloaded.find(month => month?.[date])?.[date];
        if (saved?.date === date) days[date] = saved;
      }
      publish(true);
      const revalidate = refreshRequest !== lastHandledRefresh.current;
      const results = await Promise.all(dates.map(async date => {
        if (!revalidate && days[date]?.date === date) return false;
        try {
          days[date] = await schedule.fetchDay(place, method, date, madhhab, controller.signal);
          return true;
        } catch { return false; }
      }));
      if (!active) return;
      for (const storedDate of Object.keys(days)) {
        if (storedDate < schedule.offsetDay(day,-3) || storedDate > schedule.offsetDay(day,4)) delete days[storedDate];
      }
      lastHandledRefresh.current = refreshRequest;
      publish(!results[0]);
      setPending(false);
      if (results.some(Boolean)) await AsyncStorage.setItem(CACHE, JSON.stringify({ key, days })).catch(() => {});
    }
    load().catch(() => { if (active) setPending(false); }).finally(() => clearTimeout(timeout));
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [key, day, tomorrow, yesterday, focused, revision, refreshRequest]);


  if (!settings) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: palette.surface }]} edges={['top']}>
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={palette.accent} />
          <Text style={{ color: palette.muted }}>{tr('mosqueSchedule.loadingPrayerTimes')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.surface }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <View style={styles.hero}>
            <View pointerEvents="none" style={styles.heroHalo} />
            <View pointerEvents="none" style={[styles.heroHalo, styles.innerHalo]} />
            <View style={styles.toolbar}>
              <TouchableOpacity
                testID="prayer-city"
                accessibilityRole="button"
                accessibilityLabel={[cityName, tr('settings.location', { ns: 'common' })].filter(Boolean).join(' · ')}
                onPress={openLocation}
                style={styles.cityButton}
              >
                <Ionicons name="location-outline" size={17} color={hero.gold} />
                <Text style={styles.cityText} numberOfLines={2}>{cityName || tr('settings.location', { ns: 'common' })}</Text>
                <Ionicons name="chevron-down" size={13} color={hero.muted} />
              </TouchableOpacity>
              {place && <>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('prayerTimes.refreshTimes')} onPress={reloadTimes} style={styles.iconButton}>
                  <Ionicons name="refresh-outline" size={18} color={hero.text} />
                </TouchableOpacity>
                <OfflineButton iconOnly tint={hero.text} saved={savedMonth === key + day.slice(0, 7)}
                  label={savedMonth === key + day.slice(0, 7) ? 'library.updateMonth' : 'library.saveMonth'}
                  onSave={async () => { await savePrayerMonth(place, method, key, day, madhhab); refresh(); }} />
              </>}
            </View>

            {!place ? (
              <View style={styles.summary}>
                <Text accessibilityRole="header" style={styles.headline}>{tr('general.title')}</Text>
                <Text style={styles.heroLabel}>{tr('prayerTimes.chooseArea')}</Text>
                <TouchableOpacity accessibilityRole="button" onPress={openLocation} style={styles.locationAction}>
                  <Ionicons name="navigate-outline" size={17} color={hero.background} />
                  <Text style={styles.locationText}>{tr('locationSettings.updateLocation')}</Text>
                </TouchableOpacity>
              </View>
            ) : <>
              <View style={styles.summary}>
                {currentWindow ? (
                  <>
                    <View testID="current-prayer" style={styles.headlineRow}>
                      <View style={styles.primaryLabel}>
                        <Text style={styles.currentLabel}>{tr('prayerTimes.currentPrayer')}</Text>
                        <Text accessibilityRole="header" style={styles.headline}>{prayerLabel(currentWindow.name)}</Text>
                      </View>
                      <View style={styles.timing}>
                        <Text style={styles.heroLabel}>{tr('general.end')}</Text>
                        <Text style={styles.highlightTime}>{clock(currentWindow.end)}</Text>
                      </View>
                    </View>
                    {nextPrayer && <View style={styles.nextRow}>
                      <Ionicons name="time-outline" size={14} color={hero.muted} />
                      <Text style={[styles.heroLabel, styles.nextLabel]}>{tr('prayers.nextPrayer', { ns: 'common' })} · {prayerLabel(nextPrayer.name)}</Text>
                      <Text style={styles.nextTime}>{clock(nextPrayer.time)}</Text>
                    </View>}
                  </>
                ) : nextPrayer ? (
                  <View style={styles.headlineRow}>
                    <View style={styles.primaryLabel}>
                      <Text style={styles.heroLabel}>{tr('prayers.nextPrayer', { ns: 'common' })}</Text>
                      <Text accessibilityRole="header" style={styles.headline}>{prayerLabel(nextPrayer.name)}</Text>
                    </View>
                    <Text style={styles.highlightTime}>{clock(nextPrayer.time)}</Text>
                  </View>
                ) : <Text accessibilityRole="header" style={styles.headline}>{tr('general.title')}</Text>}
              </View>
              <View style={styles.dateControls}>
                <TouchableOpacity testID="prayer-previous-day" accessibilityRole="button" accessibilityLabel={tr('library.previous')}
                  onPress={() => setChosenDay(schedule.offsetDay(day, -1))} style={styles.iconButton}>
                  <Ionicons name={isRTL ? 'chevron-forward' : 'chevron-back'} size={18} color={hero.text} />
                </TouchableOpacity>
                <Text style={styles.dateLabel}>{formatDate(selectedDate, { weekday: 'long', month: 'short', day: 'numeric' })}</Text>
                {!isToday && <TouchableOpacity accessibilityRole="button" onPress={() => setChosenDay(null)} style={styles.todayButton}>
                  <Text style={styles.todayText}>{tr('prayers.today', { ns: 'common' })}</Text>
                </TouchableOpacity>}
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('library.next')}
                  onPress={() => setChosenDay(schedule.offsetDay(day, 1))} style={styles.iconButton}>
                  <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={18} color={hero.text} />
                </TouchableOpacity>
              </View>
            </>}
          </View>

          {place && (validDay ? (
            <View style={styles.section}>
              <PrayerScheduleTable colors={palette} ranges={ranges} clock={clock} current={currentWindow?.date === day ? currentWindow.name : null} />
              {hasRestrictions && <PrayerScheduleTable colors={palette} restricted periods={periods} clock={clock}
                current={active.restricted?.date === day ? active.restricted.name : null} />}
              {(matching?.offline || place.lastKnown) && <Text style={[styles.caption, { color: palette.muted }]}>{tr('prayerTimes.savedSchedule')}</Text>}
            </View>
          ) : (
            <View accessibilityLiveRegion="polite" style={[styles.message, { backgroundColor: palette.card, borderColor: palette.line }]}>
              {pending && <ActivityIndicator color={palette.accent} />}
              <Text style={[styles.messageText, { color: palette.muted }]}>{tr(pending ? 'mosqueSchedule.loadingPrayerTimes' : 'prayerTimes.noVerifiedTimes')}</Text>
              {!pending && <TouchableOpacity accessibilityRole="button" style={styles.iconButton} onPress={reloadTimes}>
                <Text style={[styles.linkText, { color: palette.accent }]}>{tr('actions.retry', { ns: 'common' })}</Text>
              </TouchableOpacity>}
            </View>
          ))}

          <View style={styles.section}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: palette.text }]}>{tr('prayerTimes.quickActions')}</Text>
            <View style={styles.actionGrid}>
              {quickActions.map(({ title, namespace, icon, screen, params }) => (
                <TouchableOpacity key={title} accessibilityRole="button"
                  style={[styles.action, { backgroundColor: palette.card, borderColor: palette.line }]}
                  onPress={() => navigation.navigate(screen, params)}>
                  <View style={[styles.actionIcon, { backgroundColor: palette.tile }]}>
                    <Ionicons name={icon} size={21} color={palette.accent} />
                  </View>
                  <Text style={[styles.actionText, { color: palette.text }]}>{tr(title, { ns: namespace })}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {place && <View style={[styles.settingsCard, { borderColor: palette.line, backgroundColor: palette.card }]}>
            <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('PrayerTimeCalculation')} style={styles.settingsLink}>
              <Ionicons name="options-outline" size={18} color={palette.accent} />
              <Text style={[styles.linkText, styles.settingsLabel, { color: palette.text }]}>{tr('general.school')} · {tr('general.' + (madhhab || 'shafii'))}</Text>
              <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={16} color={palette.muted} />
            </TouchableOpacity>
            {validDay && <>
              <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showDetails }} onPress={() => setShowDetails(value => !value)}
                style={[styles.settingsLink, styles.detailsLink, { borderTopColor: palette.line }]}>
                <Ionicons name="information-circle-outline" size={18} color={palette.accent} />
                <Text style={[styles.linkText, styles.settingsLabel, { color: palette.text }]}>{tr('general.method')}</Text>
                <Ionicons name={showDetails ? 'chevron-up' : 'chevron-down'} size={16} color={palette.muted} />
              </TouchableOpacity>
              {showDetails && <View style={styles.details}>
                <Text style={[styles.caption, { color: palette.muted }]}>{[validDay.zone, validDay.method].filter(Boolean).join(' · ')}</Text>
                <Text style={[styles.caption, { color: palette.muted }]}>{tr('general.range')}</Text>
                {Object.entries(night).map(([label, time]) => <Text key={label} style={[styles.caption, { color: palette.muted }]}>{tr('general.' + label)} · {clock(time)}</Text>)}
                {madhhab === 'maliki' && <Text style={[styles.caption, { color: palette.muted }]}>{tr('general.malikiNote')}</Text>}
                <Text style={[styles.caption, { color: palette.muted }]}>{tr('general.guidance')}</Text>
              </View>}
              {validDay.polar && <Text style={[styles.caption, styles.polar, { color: palette.caution, backgroundColor: palette.cautionSoft }]}>{tr('general.polar')}</Text>}
            </>}
          </View>}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 24 },
  content: { alignSelf: 'center', maxWidth: 620, width: '100%', gap: 12 },
  section: { gap: 8 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10, padding: 20 },
  hero: { borderRadius: 24, overflow: 'hidden', backgroundColor: hero.background, paddingHorizontal: 13 },
  heroHalo: { position: 'absolute', width: 260, height: 260, borderRadius: 130, borderWidth: 1, borderColor: '#345B4D', top: -67, end: -115 },
  innerHalo: { width: 220, height: 220, borderRadius: 110, top: -47, end: -95 },
  toolbar: { flexDirection: 'row', alignItems: 'center' },
  cityButton: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  cityText: { color: hero.text, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  iconButton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  summary: { paddingHorizontal: 3, paddingTop: 3, paddingBottom: 8, gap: 5 },
  headlineRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 5 },
  primaryLabel: { flexShrink: 1, gap: 1 },
  headline: { color: hero.text, fontSize: 28, fontWeight: '800' },
  timing: { gap: 2 },
  heroLabel: { color: hero.muted, fontSize: 13, fontWeight: '500' },
  currentLabel: { color: hero.gold, fontSize: 13, fontWeight: '800' },
  highlightTime: { color: hero.gold, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  nextRow: { flexDirection: 'row', alignItems: 'center', minHeight: 22, gap: 6 },
  nextLabel: { flex: 1 },
  nextTime: { color: hero.text, fontSize: 13, fontWeight: '700', flexShrink: 1, fontVariant: ['tabular-nums'] },
  dateControls: { borderTopColor: hero.line, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center' },
  dateLabel: { color: hero.text, flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '600' },
  todayButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 5 },
  todayText: { color: hero.gold, fontSize: 12, fontWeight: '800' },
  locationAction: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, backgroundColor: hero.gold, borderRadius: 12, paddingHorizontal: 12, marginVertical: 6 },
  locationText: { color: hero.background, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  caption: { fontSize: 13, lineHeight: 19 },
  message: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10 },
  messageText: { flex: 1, fontSize: 14, lineHeight: 20 },
  sectionTitle: { fontSize: 20, fontWeight: '800' },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  action: { flexGrow: 1, flexBasis: '30%', minHeight: 74, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 7, paddingHorizontal: 4 },
  actionIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  actionText: { flexShrink: 1, textAlign: 'center', fontSize: 13, fontWeight: '700' },
  settingsCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, paddingHorizontal: 12 },
  settingsLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  settingsLabel: { flex: 1 },
  detailsLink: { borderTopWidth: StyleSheet.hairlineWidth },
  details: { gap: 5, paddingBottom: 12 },
  polar: { borderRadius: 10, padding: 8, marginBottom: 10 },
  linkText: { fontSize: 14, fontWeight: '700' },
});
