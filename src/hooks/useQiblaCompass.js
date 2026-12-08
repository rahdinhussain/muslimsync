import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useAppLocale } from '../context/LocaleContext';
import { withLocationTimeout } from '../utils/locationCache';
import { readPlace, resolvePrayerCity, subscribePrayerPlace } from '../utils/prayerPreferences';
import compass from '../utils/qibla.cjs';

const INITIAL_DIAL = { heading: null, status: 'waiting', aligned: false };
const HEADING_TIMEOUT_MS = 4000;
const DIAL_EASING_MS = 160;
const MIN_HEADING_CHANGE = 0.2;
const LEGACY_CITY_COORDINATES = '@qibla_legacy_city_coordinates_v1';

function locateBearing(place, coords) {
  const direction = compass.directionToKaaba(coords?.latitude, coords?.longitude);
  return direction && {
    ...direction,
    coords: { latitude: coords.latitude, longitude: coords.longitude, altitude: coords.altitude },
    label: place?.label || [place?.city, place?.country].filter(Boolean).join(', '),
  };
}

function useQiblaPosition(visible, locale) {
  const [position, setPosition] = useState(null);
  const [locationFailed, setLocationFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const requestPermission = useRef(false);

  useEffect(() => subscribePrayerPlace(() => setRevision(value => value + 1)), []);

  useEffect(() => {
    if (!visible) return;
    let live = true;
    const promptForLocation = requestPermission.current;
    requestPermission.current = false;
    setLocationFailed(false);

    async function update() {
      const place = await readPlace();
      if (!live) return;
      const saved = locateBearing(place, place);
      if (place?.mode === 'city') {
        setPosition(saved);
        if (!saved) {
          const cityKey = JSON.stringify([place.city, place.state, place.country]);
          const cache = await AsyncStorage.getItem(LEGACY_CITY_COORDINATES)
            .then(JSON.parse).catch(() => null);
          if (!live) return;
          const cached = cache?.cityKey === cityKey && locateBearing(place, cache);
          if (cached) {
            setPosition(cached);
            return;
          }
          const coords = await resolvePrayerCity(place, locale);
          if (!live) return;
          const verified = locateBearing(place, coords);
          setPosition(verified);
          setLocationFailed(!verified);
          if (verified) {
            await AsyncStorage.setItem(LEGACY_CITY_COORDINATES, JSON.stringify({
              cityKey,
              latitude: coords.latitude,
              longitude: coords.longitude,
            })).catch(() => {});
          }
        }
        return;
      }

      const { status } = promptForLocation
        ? await Location.requestForegroundPermissionsAsync()
        : await Location.getForegroundPermissionsAsync();
      if (!live) return;
      if (status !== 'granted') {
        setPosition(null);
        setLocationFailed(true);
        return;
      }

      setPosition(saved);
      try {
        const fix = await withLocationTimeout(Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          mayShowUserSettingsDialog: promptForLocation,
        }), 10000);
        const current = locateBearing(place, fix?.coords);
        if (live && current) setPosition(current);
        if (live && !saved && !current) setLocationFailed(true);
      } catch {
        if (live && !saved) setLocationFailed(true);
      }
    }

    update().catch(() => {
      if (live) {
        setPosition(null);
        setLocationFailed(true);
      }
    });
    return () => { live = false; };
  }, [locale, visible, revision]);

  function refreshLocation() {
    requestPermission.current = true;
    setRevision(value => value + 1);
  }
  return { position, locationFailed, refreshLocation };
}

function useLiveDial(position, visible) {
  const [dial, setDial] = useState(INITIAL_DIAL);
  const bearing = position?.bearing;
  const { latitude, longitude, altitude } = position?.coords || {};

  useEffect(() => {
    setDial(INITIAL_DIAL);
    if (!visible || bearing == null) return;
    const declination = compass.magneticDeclination({ latitude, longitude, altitude });
    if (declination == null) {
      setDial({ ...INITIAL_DIAL, status: 'unavailable' });
      return;
    }

    let live = true;
    let accelerationSubscription, magneticSubscription;
    let gravity, frame;
    let shown = null, target = null, from = null, started = null;
    let usable = false, aligned = false;
    const timeout = setTimeout(() => {
      if (live) setDial({ ...INITIAL_DIAL, status: 'unavailable' });
    }, HEADING_TIMEOUT_MS);

    function showHeading() {
      aligned = compass.isAligned(bearing, shown, usable, aligned);
      const next = { heading: shown, status: usable ? 'ready' : 'calibrate', aligned };
      setDial(previous => previous.heading === next.heading && previous.status === next.status &&
        previous.aligned === next.aligned ? previous : next);
    }

    function draw(timestamp) {
      frame = undefined;
      if (!live) return;
      started ??= timestamp;
      const step = Math.min(1, (timestamp - started) / DIAL_EASING_MS);
      shown = from + (target - from) * (1 - (1 - step) ** 2);
      showHeading();
      if (step < 1) frame = requestAnimationFrame(draw);
    }

    function update(magnetic) {
      if (!live) return;
      const reading = compass.headingFromSensors(gravity, magnetic, declination, Platform.OS === 'ios');
      if (!reading) return;
      clearTimeout(timeout);
      usable = reading.usable;
      if (reading.heading == null) {
        if (frame != null) cancelAnimationFrame(frame);
        frame = undefined;
        target = shown = null;
        showHeading();
        return;
      }

      if (shown == null) {
        target = shown = reading.heading;
        showHeading();
        return;
      }
      const next = compass.unwrapHeading(shown, reading.heading);
      if (Math.abs(target - next) >= MIN_HEADING_CHANGE) {
        from = shown;
        target = next;
        started = null;
      }
      if (frame == null && shown !== target) frame = requestAnimationFrame(draw);
      else if (frame == null) showHeading();
    }

    async function start() {
      // A binary without either native module still has the static bearing dial.
      const { Accelerometer, Magnetometer } = require('expo-sensors');
      const supported = await Promise.all([
        Accelerometer.isAvailableAsync(), Magnetometer.isAvailableAsync(),
      ]);
      if (!live) return;
      if (supported.some(value => !value)) {
        clearTimeout(timeout);
        setDial({ ...INITIAL_DIAL, status: 'unavailable' });
        return;
      }
      Accelerometer.setUpdateInterval(60);
      Magnetometer.setUpdateInterval(60);
      accelerationSubscription = Accelerometer.addListener(reading => { gravity = reading; });
      magneticSubscription = Magnetometer.addListener(update);
    }

    start().catch(() => {
      if (live) {
        clearTimeout(timeout);
        accelerationSubscription?.remove();
        accelerationSubscription = undefined;
        setDial({ ...INITIAL_DIAL, status: 'unavailable' });
      }
    });
    return () => {
      live = false;
      clearTimeout(timeout);
      if (frame != null) cancelAnimationFrame(frame);
      accelerationSubscription?.remove();
      magneticSubscription?.remove();
    };
  }, [altitude, bearing, latitude, longitude, visible]);

  return dial;
}

export function useQiblaCompass() {
  const focused = useIsFocused();
  const { locale } = useAppLocale();
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state !== 'background'));
    return () => subscription.remove();
  }, []);
  const visible = focused && foreground;
  const location = useQiblaPosition(visible, locale);
  const dial = useLiveDial(location.position, visible);
  return { ...location, ...dial };
}
