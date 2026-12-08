import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, TouchableOpacity, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  LocalizedSafeAreaView as SafeAreaView,
  LocalizedText as Text,
  LocalizedTextInput as TextInput,
} from '../components/LocalizedPrimitives';
import { useAppLocale } from '../context/LocaleContext';
import { useTheme } from '../hooks/useTheme';
import { tr } from '../i18n';
import { locatePrayerPlace, readPlace, resolvePrayerCity, savePlace, verifyPrayerCity } from '../utils/prayerPreferences';

export default function LocationSettingsScreen({ navigation, onComplete }) {
  const { isRTL, locale } = useAppLocale();
  const { colors, isDark } = useTheme();
  const onboarding = Boolean(onComplete);
  const [current, setCurrent] = useState(null);
  const [loading, setLoading] = useState(!onboarding);
  const [method, setMethod] = useState(null);
  const [error, setError] = useState(null);
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState('');

  useEffect(() => {
    if (onboarding) return;
    let active = true;
    readPlace().then(place => {
      if (!active || !place) return;
      setCurrent(place);
      if (place.mode === 'city') {
        setCity(place.city);
        setState(place.state || place.area?.state || '');
        setCountry(place.country);
      }
    }).catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [onboarding]);

  async function updateLocation(source) {
    if (method || loading) return;
    const name = city.trim();
    const region = state.trim();
    const area = country.trim();
    if (source === 'city' && (!name || !area)) return;

    Keyboard.dismiss();
    setMethod(source);
    setError(null);
    try {
      let place;
      if (source === 'city') {
        place = { mode: 'city', city: name, country: area, label: [name, region, area].filter(Boolean).join(', ') };
        if (region) place.state = region;
        try {
          const resolved = await resolvePrayerCity(place, locale);
          if (resolved) place = { ...place, ...resolved };
          await verifyPrayerCity(place);
        } catch {
          setError('prayerTimes.noVerifiedTimes');
          return;
        }
      } else {
        try {
          place = await locatePrayerPlace();
        } catch {
          setError('locationSettings.failedToGetLocationPleaseTryAgain');
          return;
        }
      }
      await savePlace(place);
      setCurrent(place);
      if (onComplete) onComplete();
      else if (navigation.canGoBack()) navigation.goBack();
      else navigation.navigate('SettingsMain');
    } catch {
      setError('locationSettings.failedToUpdateLocationPleaseTryAgain');
    } finally {
      setMethod(null);
    }
  }

  const { accent: primary, onAccent: foreground, accentSoft: tint } = colors;
  const frame = { borderColor: colors.borderVisible || colors.border };
  const text = { color: colors.text };
  const muted = { color: colors.textSecondary };
  const input = [styles.input, frame, text, { backgroundColor: colors.surface }];
  const disabled = loading || method !== null;
  const manualDisabled = disabled || !city.trim() || !country.trim();
  const title = tr('settings.location', { ns: 'common' });
  const gpsLabel = tr(onboarding ? 'locationSettings.useMyLocation' : 'locationSettings.updateLocation');

  return (
    <SafeAreaView testID={onboarding ? 'location-onboarding' : 'location-settings'} style={[styles.page, { backgroundColor: colors.surface }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {!onboarding && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('actions.back', { ns: 'common' })}
              onPress={() => navigation.goBack()} style={styles.back} hitSlop={8}>
              <Ionicons name={isRTL ? 'arrow-forward' : 'arrow-back'} size={23} color={colors.text} />
            </TouchableOpacity>
          )}
          <View style={[styles.mark, { backgroundColor: tint }]}>
            <Ionicons name="location-outline" size={27} color={primary} />
          </View>
          <Text accessibilityRole="header" style={[styles.title, text]}>{title}</Text>
          <Text style={[styles.intro, muted]}>{tr('prayerTimes.chooseArea')}</Text>

          {loading ? <ActivityIndicator color={primary} style={styles.loader} /> : <>
            {!onboarding && current?.label && (
              <View style={[styles.current, { backgroundColor: tint }]}>
                <Ionicons name="checkmark-circle-outline" size={21} color={primary} />
                <View style={styles.currentText}>
                  <Text style={[styles.label, muted]}>{tr('locationSettings.currentLocation')}</Text>
                  <Text style={[styles.currentName, text]}>{current.label}</Text>
                </View>
              </View>
            )}

            <TouchableOpacity testID="location-use-device" accessibilityRole="button" accessibilityState={{ busy: method === 'gps', disabled }}
              accessibilityLabel={gpsLabel} disabled={disabled} onPress={() => updateLocation('gps')}
              style={[styles.button, { backgroundColor: primary, opacity: disabled && method !== 'gps' ? .55 : 1 }]}>
              {method === 'gps' ? <ActivityIndicator color={foreground} /> : <>
                <Ionicons name="navigate-outline" size={19} color={foreground} />
                <Text style={[styles.buttonText, { color: foreground }]}>{gpsLabel}</Text>
              </>}
            </TouchableOpacity>

            <View style={[styles.form, frame, { backgroundColor: colors.cardSecondary }]}>
              <View style={styles.field}>
                <Text nativeID="prayer-city-label" style={[styles.label, text]}>{tr('locationSettings.city')}</Text>
                <TextInput testID="location-city-input" accessibilityLabel={tr('locationSettings.city')}
                  accessibilityLabelledBy="prayer-city-label" autoCapitalize="words" autoCorrect={false}
                  maxLength={100} editable={!disabled} value={city} onChangeText={setCity} style={input} />
              </View>
              <View style={styles.field}>
                <Text nativeID="prayer-state-label" style={[styles.label, text]}>{tr('mosqueFinder.stateProvince')}</Text>
                <TextInput testID="location-state-input" accessibilityLabel={tr('mosqueFinder.stateProvince')}
                  accessibilityLabelledBy="prayer-state-label" autoCapitalize="words" autoCorrect={false}
                  maxLength={100} editable={!disabled} value={state} onChangeText={setState} style={input} />
              </View>
              <View style={styles.field}>
                <Text nativeID="prayer-country-label" style={[styles.label, text]}>{tr('prayerTimes.country')}</Text>
                <TextInput testID="location-country-input" accessibilityLabel={tr('prayerTimes.country')}
                  accessibilityLabelledBy="prayer-country-label" autoCapitalize="words" autoCorrect={false}
                  maxLength={100} editable={!disabled} value={country} onChangeText={setCountry} style={input} />
              </View>
              <TouchableOpacity testID="location-use-city" accessibilityRole="button"
                accessibilityLabel={tr('prayerTimes.useCity')} accessibilityState={{ busy: method === 'city', disabled: manualDisabled }}
                disabled={manualDisabled} onPress={() => updateLocation('city')}
                style={[styles.button, styles.manual, frame, { opacity: manualDisabled && method !== 'city' ? .55 : 1 }]}>
                {method === 'city' ? <ActivityIndicator color={primary} /> :
                  <Text style={[styles.buttonText, { color: primary }]}>{tr('prayerTimes.useCity')}</Text>}
              </TouchableOpacity>
            </View>

            {error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.error, { color: isDark ? '#FFB4A2' : '#A43024' }]}>{tr(error)}</Text>}
            <Text style={[styles.disclosure, muted]}>{tr('prayerTimes.areaDisclosure')}</Text>
            <Text style={[styles.label, muted]}>
              <Text accessibilityRole="link" onPress={() => Linking.openURL('https://open-meteo.com/en/docs/geocoding-api')}>Open-Meteo</Text>
              {' · '}
              <Text accessibilityRole="link" onPress={() => Linking.openURL('https://www.geonames.org/')}>GeoNames</Text>
            </Text>
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 28, width: '100%', maxWidth: 560, alignSelf: 'center' },
  back: { alignSelf: 'flex-start', justifyContent: 'center', minWidth: 44, minHeight: 44, marginBottom: 6 },
  mark: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { fontSize: 31, fontWeight: '700', marginBottom: 6 },
  intro: { fontSize: 15, lineHeight: 22, marginBottom: 19 },
  loader: { marginTop: 30 },
  current: { borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 14, padding: 14 },
  currentText: { flex: 1, gap: 3 },
  currentName: { fontSize: 15, fontWeight: '700' },
  button: { minHeight: 50, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, padding: 10 },
  buttonText: { fontSize: 15, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  form: { borderWidth: 1, borderRadius: 16, gap: 13, marginTop: 15, padding: 14 },
  field: { gap: 5 },
  label: { fontSize: 13, fontWeight: '600' },
  input: { fontSize: 16, borderRadius: 9, borderWidth: 1, minHeight: 45, paddingHorizontal: 12, paddingVertical: 7 },
  manual: { borderWidth: 1 },
  error: { marginTop: 12, fontSize: 14, lineHeight: 20 },
  disclosure: { fontSize: 12, lineHeight: 19, marginTop: 15 },
});
