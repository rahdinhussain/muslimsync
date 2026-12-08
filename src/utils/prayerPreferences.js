import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { getCachedLocation, clearLocationCache, withLocationTimeout } from './locationCache';
import countries from '../config/directoryCountries.json';
import schedule from './prayerSchedule.cjs';

const METHOD = '@prayer_method_v2';
const PLACE = '@prayer_place_v2';
const placeListeners = new Set();
let placeRevision = 0;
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
const writePlace = place => AsyncStorage.setItem(PLACE, JSON.stringify(place));
export function subscribePrayerPlace(listener) {
  placeListeners.add(listener);
  return () => placeListeners.delete(listener);
}
export async function savePlace(place) {
  const revision = ++placeRevision;
  await writePlace(place);
  if (revision === placeRevision) placeListeners.forEach(listener => listener(place));
}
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
    return await schedule.fetchDay(place, method, schedule.dayKey(new Date()), madhhab, controller.signal);
  } finally {
    clearTimeout(timeout);
  }
}

const locationNameKey = name => (name || '').normalize('NFKD')
  .replace(/(\p{Script=Latin})\p{M}+/gu, '$1').replace(/[\p{P}\p{Z}]/gu, '').toLowerCase();
const commonCountryCodes = { uk: 'GB', usa: 'US', unitedstatesofamerica: 'US', uae: 'AE' };

export function countryCodeForName(name, locale = 'en') {
  if (!name) return undefined;
  const code = name.trim().toUpperCase();
  if (Object.hasOwn(countries, code)) return code;
  const key = locationNameKey(name);
  if (Object.hasOwn(commonCountryCodes, key)) return commonCountryCodes[key];
  let displayNames;
  try { displayNames = new Intl.DisplayNames([locale], { type: 'region' }); } catch { /* English names remain available. */ }
  return Object.keys(countries).find(region => locationNameKey(countries[region]) === key ||
    locationNameKey(displayNames?.of(region)) === key);
}

async function lookupPrayerCity(place, locale) {
  const countryCode = countryCodeForName(place.country, locale);
  const qualifier = countryCode ? place.state : place.country;
  const query = new URLSearchParams({ name: [place.city, qualifier].filter(Boolean).join(', '), count: '20', language: locale });
  if (countryCode) query.set('countryCode', countryCode);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + query, { signal: controller.signal });
    if (!response.ok) return null;
    const { results = [] } = await response.json();
    const city = locationNameKey(place.city);
    const country = locationNameKey(place.country);
    const match = results.find(row => locationNameKey(row.name) === city && row.feature_code?.startsWith('PPL') &&
      (countryCode ? row.country_code === countryCode : locationNameKey(row.country) === country) &&
      Number.isFinite(row.latitude) && Math.abs(row.latitude) <= 90 &&
      Number.isFinite(row.longitude) && Math.abs(row.longitude) <= 180);
    if (!match) return null;
    return {
      latitude: match.latitude,
      longitude: match.longitude,
      timezonestring: match.timezone,
      area: {
        countryCode: match.country_code,
        countryName: match.country,
        state: match.admin1 || place.state || '',
        city: match.name,
      },
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

let lastCityLookup;
export function resolvePrayerCity(place, locale = 'en') {
  const key = JSON.stringify([place.city, place.state, place.country, locale]);
  if (lastCityLookup?.key === key) return lastCityLookup.result;
  const lookup = { key, result: null };
  lookup.result = lookupPrayerCity(place, locale).then(result => {
    if (!result && lastCityLookup === lookup) lastCityLookup = undefined;
    return result;
  });
  lastCityLookup = lookup;
  return lookup.result;
}

async function reversePrayerLocation(coords) {
  try {
    const [address] = await withLocationTimeout(Location.reverseGeocodeAsync(coords), 3000);
    return address;
  } catch {
    return null;
  }
}

function addressArea(address) {
  return {
    countryCode: address?.isoCountryCode || '',
    countryName: address?.country || '',
    state: address?.region || '',
    city: address?.city || address?.subregion || '',
  };
}

export async function prayerPlaceArea(place, locale) {
  if (place?.mode === 'city') {
    if (place.area) return place.area;
    const resolved = await resolvePrayerCity(place, locale);
    return resolved?.area || { countryName: place.country.trim(), state: place.state || '', city: place.city.trim() };
  }
  if (place?.mode !== 'gps') return null;
  if (place.area?.countryCode || place.area?.countryName) return place.area;

  // Fill in older GPS selections using their saved coordinates and existing permission.
  const permission = await Location.getForegroundPermissionsAsync();
  const address = permission.status === 'granted'
    ? await reversePrayerLocation({ latitude: place.latitude, longitude: place.longitude })
    : null;
  const area = addressArea(address);
  area.countryCode = place.countryCode || area.countryCode;
  area.countryName = place.countryName || area.countryName;
  return area;
}

export async function locatePrayerPlace({ requestPermission = true } = {}) {
  const { latitude, longitude } = await getCachedLocation(true, { requestPermission });
  const coords = { latitude: Number(latitude.toFixed(2)), longitude: Number(longitude.toFixed(2)) };
  const address = await reversePrayerLocation(coords);
  const area = addressArea(address);
  const label = area.city || [coords.latitude, coords.longitude].join(', ');
  return { mode: 'gps', ...coords, area, label, updated: Date.now() };
}
export async function currentPrayerPlace() {
  const revision = placeRevision;
  await AsyncStorage.multiRemove(['@prayer_location_lat', '@prayer_location_lng', '@prayer_city_name']);
  const saved = await readUsablePrayerPlace();
  if (saved?.mode !== 'gps') return saved;
  // Keep the last chosen area available offline; do not silently change cities.
  if (Date.now() - saved.updated < 300000) return saved;
  try {
    const fresh = await locatePrayerPlace({ requestPermission: false });
    const selectedArea = await prayerPlaceArea(saved);
    // Prayer times follow GPS. Directory filters follow the location explicitly chosen in the app.
    const area = selectedArea?.countryCode || selectedArea?.countryName ? selectedArea : fresh.area;
    const place = { ...fresh, area };
    if (revision !== placeRevision) return readUsablePrayerPlace();
    await writePlace(place);
    return place;
  } catch {
    return { ...saved, lastKnown: true };
  }
}
export function placeKey(place, method, madhhab) {
  const key = ['windows-v3', method, madhhab, place.city?.toLowerCase() || '', place.country?.toLowerCase() || '', place.latitude ?? null, place.longitude ?? null];
  return JSON.stringify(place.state ? [...key, place.state.toLowerCase()] : key);
}
