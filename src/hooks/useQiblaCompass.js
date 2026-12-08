import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import * as Location from 'expo-location';
import compass from '../utils/qibla.cjs';

const MAX_FIX_AGE = 120000;
const LOCATION_TIMEOUT = 18000;
const HEADING_TIMEOUT = 5000;

export function useQiblaCompass() {
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [revision, setRevision] = useState(0);
  const [position, setPosition] = useState(null);
  const [locationFailed, setLocationFailed] = useState(false);
  const [headingStatus, setHeadingStatus] = useState('waiting');
  const [aligned, setAligned] = useState(false);
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      setForeground(state !== 'background');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!focused || !foreground) return;

    let live = true;
    let locationSubscription, headingSubscription, locationTimer, headingTimer;
    let headingStarted = false;
    let latestFix = -Infinity;
    let bearing = null;
    let declination = null;
    let angle = null;
    let lastSample = null;

    setPosition(null);
    setLocationFailed(false);
    setHeadingStatus('waiting');
    setAligned(false);
    rotation.setValue(0);

    function unavailableHeading() {
      if (!live) return;
      clearTimeout(headingTimer);
      angle = null;
      rotation.stopAnimation();
      setHeadingStatus('unavailable');
      setAligned(false);
    }

    function updateHeading(sample) {
      if (!live) return;
      lastSample = sample;
      const heading = compass.trueHeadingFromSample(sample, declination);
      if (heading == null) {
        unavailableHeading();
        return;
      }
      clearTimeout(headingTimer);
      const nextAngle = compass.unwrapHeading(angle, heading);
      if (angle == null) {
        rotation.setValue(-nextAngle);
      } else if (angle !== nextAngle) {
        // Animate to the latest measurement. Some devices stop sending samples
        // while stationary, so every animation must settle on its target.
        Animated.timing(rotation, {
          toValue: -nextAngle,
          duration: 140,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
          isInteraction: false,
        }).start();
      }
      angle = nextAngle;
      setHeadingStatus(sample.accuracy >= 2 ? 'ready' : 'calibrate');
      setAligned(previous => compass.isAligned(bearing, heading, sample.accuracy, previous));
    }

    async function watchHeading() {
      if (headingStarted) return;
      headingStarted = true;
      headingTimer = setTimeout(unavailableHeading, HEADING_TIMEOUT);
      try {
        const subscription = await Location.watchHeadingAsync(updateHeading, unavailableHeading);
        if (live) headingSubscription = subscription;
        else subscription.remove();
      } catch {
        unavailableHeading();
      }
    }

    function acceptFix(fix) {
      const timestamp = fix?.timestamp;
      if (!live || !Number.isFinite(timestamp) || timestamp <= latestFix ||
          Date.now() - timestamp > MAX_FIX_AGE || !fix.coords) return;
      const direction = compass.directionToKaaba(fix.coords.latitude, fix.coords.longitude);
      if (!direction) return;

      latestFix = timestamp;
      clearTimeout(locationTimer);
      setLocationFailed(false);
      setPosition(direction);
      bearing = direction.bearing;
      declination = compass.magneticDeclination(fix.coords);
      if (lastSample) updateHeading(lastSample);
      if (bearing != null) watchHeading();
    }

    async function startLocation() {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (!live) return;
        if (status !== 'granted') {
          setLocationFailed(true);
          return;
        }

        locationTimer = setTimeout(() => setLocationFailed(true), LOCATION_TIMEOUT);
        Location.getLastKnownPositionAsync({ maxAge: MAX_FIX_AGE, requiredAccuracy: 5000 })
          .then(acceptFix).catch(() => {});
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
          .then(acceptFix).catch(() => {});

        const subscription = await Location.watchPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          distanceInterval: 20,
          timeInterval: 5000,
          mayShowUserSettingsDialog: false,
        }, acceptFix);
        if (live) locationSubscription = subscription;
        else subscription.remove();
      } catch {
        if (live && !locationTimer) setLocationFailed(true);
      }
    }

    startLocation();
    return () => {
      live = false;
      clearTimeout(locationTimer);
      clearTimeout(headingTimer);
      locationSubscription?.remove();
      headingSubscription?.remove();
      rotation.stopAnimation();
    };
  }, [focused, foreground, revision, rotation]);

  return {
    position,
    locationFailed,
    headingStatus,
    aligned,
    rotation,
    refresh: () => setRevision(value => value + 1),
  };
}
