import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { getCachedLocation, clearLocationCache, withLocationTimeout } from './locationCache';
import schedule from './prayerSchedule.cjs';

const METHOD = '@prayer_method_v2';
const PLACE = '@prayer_place_v2';
export const CACHE = '@prayer_window_v3';
export const MADHHABS = ['shafii','hanafi','maliki','hanbali'];
export async function readMadhhab() {
  const value = await AsyncStorage.getItem('@prayer_madhhab');
  return MADHHABS.includes(value) ? value : 'shafii';
}
export const writeMadhhab = value => AsyncStorage.setItem('@prayer_madhhab', value);

export async function readMethod() {
  const [current, old] = await AsyncStorage.multiGet([METHOD, '@prayer_calculation_method']);
  return schedule.migrateMethod(current[1], old[1]);
}
export const writeMethod = value => AsyncStorage.setItem(METHOD, String(value));
export const savePlace = place => AsyncStorage.setItem(PLACE, JSON.stringify(place));
export async function readPlace() {
  const raw = await AsyncStorage.getItem(PLACE);
  if (!raw) return null;
  let place;
  try { place = JSON.parse(raw); } catch { return null; }
  if (place?.mode === 'city' && typeof place.city === 'string' && place.city.trim() &&
      typeof place.country === 'string' && place.country.trim()) return place;
  if (place?.mode === 'gps' && Number.isFinite(place.latitude) && Math.abs(place.latitude) <= 90 &&
      Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180) return place;
  return null;
}
export async function readUsablePrayerPlace() {
  const place = await readPlace();
  if (place?.mode !== 'gps') return place;
  const permission = await Location.getForegroundPermissionsAsync();
  if (permission.status === 'granted') return place;
  await clearLocationCache();
  return null;
}
export async function verifyPrayerCity(place) {
  const [method, madhhab] = await Promise.all([readMethod(), readMadhhab()]);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    await schedule.fetchDay(place, method, schedule.dayKey(new Date()), madhhab, controller.signal);
  } finally {
    clearTimeout(timeout);
  }
}

async function reversePrayerLocation(coords) {
  try {
    const [address] = await withLocationTimeout(Location.reverseGeocodeAsync(coords), 3000);
    return address;
  } catch {
    return null;
  }
}

export async function readPrayerCountry() {
  const place = await readPlace();
  if (place?.mode === 'city') return place.country.trim();
  if (place?.mode !== 'gps') return null;
  if (place.countryCode || place.countryName) return place.countryCode || place.countryName;

  // Earlier GPS selections stored coordinates but no country. Look up that
  // saved area without requesting permissions or another GPS fix.
  const permission = await Location.getForegroundPermissionsAsync();
  if (permission.status !== 'granted') return null;
  const address = await reversePrayerLocation({ latitude: place.latitude, longitude: place.longitude });
  return address?.isoCountryCode || address?.country || null;
}

export async function locatePrayerPlace({ requestPermission = true } = {}) {
  const { latitude, longitude } = await getCachedLocation(true, { requestPermission });
  const coords = { latitude: Number(latitude.toFixed(2)), longitude: Number(longitude.toFixed(2)) };
  const address = await reversePrayerLocation(coords);
  const label = address?.city || address?.subregion || [coords.latitude, coords.longitude].join(', ');
  const place = { mode: 'gps', ...coords, label, updated: Date.now() };
  if (address?.isoCountryCode) place.countryCode = address.isoCountryCode;
  else if (address?.country) place.countryName = address.country;
  return place;
}
export async function currentPrayerPlace() {
  await AsyncStorage.multiRemove(['@prayer_location_lat', '@prayer_location_lng', '@prayer_city_name']);
  const saved = await readUsablePrayerPlace();
  if (saved?.mode !== 'gps') return saved;
  // Keep the last chosen area available offline; do not silently change cities.
  if (Date.now() - saved.updated < 300000) return saved;
  try {
    const fresh = await locatePrayerPlace({ requestPermission: false });
    // Prayer times follow GPS. The mosque directory keeps the country chosen in setup or Settings.
    const { countryCode, countryName } = saved.countryCode || saved.countryName ? saved : fresh;
    const place = { ...fresh, countryCode, countryName };
    await savePlace(place);
    return place;
  } catch {
    return { ...saved, lastKnown: true };
  }
}
export function placeKey(place, method, madhhab) {
  return JSON.stringify(['windows-v3', method, madhhab, place.city?.toLowerCase() || '', place.country?.toLowerCase() || '', place.latitude ?? null, place.longitude ?? null]);
}
