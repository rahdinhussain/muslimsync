import {readDirectory,downloadDirectory,forgetDirectory} from '../utils/offlineContent';
import {OfflineButton} from '../components/OfflineButton';
import { useDirectoryCountry, useDirectoryArea, countryLabel } from '../context/DirectoryCountry';
import { LocalizedSafeAreaView as SafeAreaView } from '../components/LocalizedPrimitives';
import { LocalizedText as Text, LocalizedTextInput as TextInput } from '../components/LocalizedPrimitives';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Modal, Linking } from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { ScreenIntro } from '../components/ScreenIntro';
import { useTheme } from '../hooks/useTheme';
import { supabase } from '../lib/supabase';
import { tr } from '../i18n';
import { useAppLocale } from '../context/LocaleContext';

const nameKey = value => (value || '').normalize('NFKD').replace(/[\p{M}\p{P}\p{Z}]/gu, '').toLowerCase();
const regionName = value => (value || '').replace(/\s+(division|province|prefecture|region|state|territory)$/i, '');
const stateKey = value => nameKey(regionName(value));
const initials = value => nameKey((regionName(value).match(/\b\p{L}/gu) || []).join(''));

function defaultFilters(area, facets) {
  if (!area) return { state: '', city: '' };
  const cityKey = nameKey(area.city);
  const cityRows = cityKey ? facets.filter(row => nameKey(row.city) === cityKey) : [];
  const regionKey = stateKey(area.state);
  const regionAlias = initials(area.state);
  const inRegion = row => !regionKey || stateKey(row.state) === regionKey ||
    (regionKey.length > 1 && initials(row.state) === regionKey) ||
    (regionAlias.length > 1 && stateKey(row.state) === regionAlias);
  const matches = cityRows.filter(inRegion);
  const cityStates = new Set(matches.map(row => stateKey(row.state)).filter(Boolean));
  const matchedCity = matches[0]?.city || area.city || '';
  const matchedState = (cityStates.size === 1 && matches.find(row => row.state)?.state) ||
    (regionKey && facets.find(inRegion)?.state) || area.state || '';
  return { state: matchedState, city: matchedCity };
}

export default function MosqueFinderScreen() {
  const { locale, isRTL } = useAppLocale();

  const { colors, isDark } = useTheme();
  const navigation = useNavigation();
  const PAGE_SIZE = 20;
  const [searchQuery, setSearchQuery] = useState('');
  const [mosques, setMosques] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const filterCountry = useDirectoryCountry();
  const area = useDirectoryArea();
  const [chosenFilters, setChosenFilters] = useState(null);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [showStateOptions, setShowStateOptions] = useState(false);
  const [showCityOptions, setShowCityOptions] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore,setMore] = useState(false);
  const [facets,setFacets] = useState(null);
  const scrollViewRef = useRef(null);
  const [stored,setStored]=useState(undefined);
  useEffect(()=>{let live=true;readDirectory(filterCountry).then(rows=>{if(live)setStored(rows);}).catch(()=>{if(live)setStored(null);});return ()=>{live=false;};},[filterCountry]);
  const defaults = useMemo(() => defaultFilters(area, facets ?? []), [area, facets]);
  const { state: filterState, city: filterCity } = chosenFilters || defaults;
  const readyToSearch = stored !== undefined && (facets !== null || !area);
  const queryId = JSON.stringify([searchQuery.trim(),filterCountry,filterState,filterCity]);
  const activeQuery = useRef(null);
  useEffect(() => {
    let live = true;
    if(stored===undefined)return;
    if(stored){setFacets(stored);return;}
    const fetchTimeout = setTimeout(() => {
      live = false;
      setFacets([]);
    }, 5000);
    (async () => {
      const rows = [];
      for (let start=0;live; start+=500) {
        const {data,error}=await supabase.from('directory_mosque_locations').select('state,city').eq('country_code',filterCountry)
          .order('state').order('city').range(start,start+499);
        if (!live) return;
        if (error) break;
        rows.push(...(data || []));
        if ((data?.length || 0)<500) break;
      }
      if (live) setFacets(rows);
    })().catch(() => { if (live) setFacets([]); }).finally(() => clearTimeout(fetchTimeout));
    return () => {live=false;clearTimeout(fetchTimeout);};
  }, [filterCountry,stored]);
  useEffect(() => {
    let live = true;
    if (activeQuery.current !== queryId) {
      activeQuery.current = queryId;
      setMosques([]); setMore(false);
      if (page !== 0) {setPage(0);return;}
    }
    if(!readyToSearch)return;
    if(stored){
      const [needle,,state,city]=JSON.parse(queryId).map(s=>s.toLowerCase());
      const matches=stored.filter(m=>(!state||m.state?.toLowerCase()===state)&&(!city||m.city?.toLowerCase()===city)&&
        [m.name,m.street,m.city,m.state,m.country,m.zip].filter(Boolean).join(' ').toLowerCase().includes(needle));
      setMosques(matches.slice(0,(page+1)*PAGE_SIZE).map(m=>({...m,address:m.street})));setMore(matches.length>(page+1)*PAGE_SIZE);
      setLoading(false);setLoadError(null);return;
    }
    const ctrl=new AbortController();
    const timer=setTimeout(async () => {
      setLoadError(null);
      try {
        const [search_text,country_filter,state_filter,city_filter]=JSON.parse(queryId);
        const {data,error}=await supabase.rpc('search_mosques',{search_text,country_filter,state_filter,city_filter,
          page_start:page*PAGE_SIZE,page_size:PAGE_SIZE+1}).abortSignal(ctrl.signal);
        if (error) throw error;
        if (!live) return;
        const batch=(data || []).slice(0,PAGE_SIZE).map(m=>({...m,address:m.street}));
        setMosques(prev=>page ? [...prev,...batch] : batch);
        setMore((data?.length || 0)>PAGE_SIZE);
      } catch { if (live) setLoadError('errors.loadMosques'); }
      finally { if (live) setLoading(false); }
    },searchQuery.trim()?200:0);
    return () => {live=false;clearTimeout(timer);ctrl.abort();};
  }, [queryId, page, stored, readyToSearch]);

  const activeFilterCount =
    (filterState ? 1 : 0) +
    (filterCity ? 1 : 0);

  const filteredMosques = mosques;
  const limitedMosques = mosques;

  const groupedByCity = useMemo(() => {
    return limitedMosques.reduce((groups, mosque) => {
      if (!groups[mosque.city]) {
        groups[mosque.city] = [];
      }
      groups[mosque.city].push(mosque);
      return groups;
    }, {});
  }, [limitedMosques]);

  // Distinct lists for dropdowns
  const availableStates = useMemo(() => [...new Set((facets ?? []).map(row=>row.state).filter(Boolean))].sort(),[facets]);
  const availableCities = useMemo(() => [...new Set((facets ?? [])
    .filter(row=>!filterState || row.state?.toLowerCase() === filterState.toLowerCase())
    .map(row=>row.city).filter(Boolean))].sort(),[facets,filterState]);

  const dynamicStyles = StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    container: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    searchContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.card,
      marginHorizontal: 20,
      marginTop: 15,
      marginBottom: 10,
      paddingHorizontal: 15,
      borderRadius: 15,
      height: 50,
      ...(isDark ? {} : {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
      }),
    },
    searchInput: {
      flex: 1,
      fontSize: 16,
      color: colors.text,
    },
    filterIconButton: {
      marginStart: 8,
      padding: 4,
      position: 'relative',
    },
    mosqueCard: {
      backgroundColor: colors.card,
      borderRadius: 15,
      padding: 20,
      marginBottom: 15,
      ...(isDark ? {} : {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
      }),
    },
    mosqueIcon: {
      width: 50,
      height: 50,
      borderRadius: 25,
      backgroundColor: colors.accentSoft,
      justifyContent: 'center',
      alignItems: 'center',
      marginEnd: 15,
    },
    mosqueName: {
      fontSize: 18,
      fontWeight: '600',
      color: colors.text,
      marginBottom: 8,
    },
    mosqueAddress: {
      fontSize: 14,
      color: colors.textSecondary,
      marginStart: 5,
      flex: 1,
    },
    mosquePhone: {
      fontSize: 14,
      color: colors.textSecondary,
      marginStart: 5,
    },
    emptyText: {
      fontSize: 16,
      color: colors.textSecondary,
      marginTop: 10,
    },
    cityHeader: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.textSecondary,
      marginTop: 10,
      marginBottom: 6,
    },
    filterModalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.4)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    filterModalContent: {
      width: '90%',
      backgroundColor: colors.surface,
      borderRadius: 20,
      padding: 20,
    },
    filterTitle: {
      fontSize: 18,
      fontWeight: '600',
      color: colors.text,
      marginBottom: 12,
    },
    filterFieldLabel: {
      fontSize: 14,
      color: colors.textSecondary,
      marginTop: 10,
      marginBottom: 4,
    },
    filterInput: {
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.cardSecondary,
      color: colors.text,
    },
    dropdownField: {
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.cardSecondary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    dropdownValueText: {
      fontSize: 14,
      color: colors.text,
    },
    dropdownPlaceholderText: {
      fontSize: 14,
      color: colors.textTertiary,
    },
    optionsList: {
      position: 'absolute',
      top: 44,
      left: 0,
      right: 0,
      maxHeight: 160,
      borderRadius: 10,
      backgroundColor: colors.cardSecondary,
      paddingVertical: 4,
      zIndex: 10,
    },
    optionItem: {
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    optionText: {
      fontSize: 14,
      color: colors.text,
    },
    filterButtonsRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginTop: 16,
    },
    filterButton: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 12,
      marginStart: 8,
      backgroundColor: colors.cardSecondary,
    },
    filterButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
    },
    filterBadge: {
      position: 'absolute',
      top: -2,
      end: -2,
      minWidth: 16,
      height: 16,
      borderRadius: 8,
      backgroundColor: colors.text,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterBadgeText: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.surface,
    },
  });

  if (loading) {
    return (
      <SafeAreaView style={dynamicStyles.safeArea} edges={['top']}>
        <View style={dynamicStyles.container}>
          <View style={styles.heroInset}>
            <ScreenIntro title={tr('directory.inCountry', { country: countryLabel(filterCountry, locale) })}
              subtitle={tr('mosqueFinder.loadingMosquesFromSupabase')} />
          </View>
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <ActivityIndicator size="large" color={colors.text} />
            <Text style={dynamicStyles.emptyText}>{tr("mosqueFinder.pleaseWait")}</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={dynamicStyles.safeArea} edges={['top']}>
      <View style={dynamicStyles.container}>
      <View style={styles.heroInset}>
        <ScreenIntro title={tr('directory.inCountry', { country: countryLabel(filterCountry, locale) })}
          subtitle={tr('mosqueFinder.browseAndFilterMosques')} />
      </View>

      <View style={{flexDirection:'row',flexWrap:'wrap',paddingHorizontal:12}}>
        <OfflineButton saved={!!stored} label={stored?'library.updateDirectory':'library.saveDirectory'} onSave={async()=>setStored(await downloadDirectory(filterCountry))}/>
        {stored && <TouchableOpacity style={{padding:12}} onPress={async()=>{await forgetDirectory(filterCountry);setStored(null);}}><Text style={{color:colors.text}}>{tr('library.remove')}</Text></TouchableOpacity>}
      </View>
      {loadError && (
        <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
          <Text style={[dynamicStyles.emptyText, { color: colors.text }]}>
            {tr(loadError)}
          </Text>
        </View>
      )}

      <View style={dynamicStyles.searchContainer}>
        <Ionicons name="search" size={20} color={colors.textSecondary} style={styles.searchIcon} />
        <TextInput
          style={dynamicStyles.searchInput}
          placeholder={tr("mosqueFinder.searchMosques")}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholderTextColor={colors.textTertiary}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={dynamicStyles.filterIconButton}
          onPress={() => setShowFilterModal(true)}
        >
          <Ionicons name="options-outline" size={22} color={colors.textSecondary} />
          {activeFilterCount > 0 && (
            <View style={dynamicStyles.filterBadge}>
              <Text style={dynamicStyles.filterBadgeText}>
                {activeFilterCount}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Filter modal */}
      <Modal
        transparent
        visible={showFilterModal}
        animationType="fade"
        onRequestClose={() => setShowFilterModal(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={dynamicStyles.filterModalOverlay}
          onPress={() => setShowFilterModal(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={dynamicStyles.filterModalContent}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={dynamicStyles.filterTitle}>{tr("mosqueFinder.filters")}</Text>

            <Text style={dynamicStyles.filterFieldLabel}>{tr('mosqueFinder.country')}</Text>
            <Text style={dynamicStyles.dropdownValueText}>{countryLabel(filterCountry, locale)}</Text>

            <Text style={dynamicStyles.filterFieldLabel}>{tr("mosqueFinder.stateProvince")}</Text>
            <View style={{ position: 'relative' }}>
              <TouchableOpacity
                style={dynamicStyles.dropdownField}
                onPress={() => {
                  if (!filterCountry) return;
                  setShowStateOptions((v) => !v);
                  setShowCityOptions(false);
                }}
                disabled={!filterCountry}
              >
                <Text
                  style={
                    filterState
                      ? dynamicStyles.dropdownValueText
                      : dynamicStyles.dropdownPlaceholderText
                  }
                >
                  {filterCountry
                    ? filterState || tr("mosqueFinder.selectStateProvince")
                    : tr("mosqueFinder.selectCountryFirst")}
                </Text>
                <Ionicons
                  name={showStateOptions ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
              {showStateOptions && (
                <ScrollView style={dynamicStyles.optionsList}>
                  {availableStates.map((state) => (
                    <TouchableOpacity
                      key={state}
                      style={dynamicStyles.optionItem}
                      onPress={() => {
                        setChosenFilters({ state, city: '' });
                        setShowStateOptions(false);
                      }}
                    >
                      <Text style={dynamicStyles.optionText}>{state}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>

            <Text style={dynamicStyles.filterFieldLabel}>{tr("mosqueFinder.city")}</Text>
            <View style={{ position: 'relative' }}>
              <TouchableOpacity
                style={dynamicStyles.dropdownField}
                onPress={() => {
                  if (!filterCountry) return;
                  setShowCityOptions((v) => !v);
                  setShowStateOptions(false);
                }}
                disabled={!filterCountry}
              >
                <Text
                  style={
                    filterCity
                      ? dynamicStyles.dropdownValueText
                      : dynamicStyles.dropdownPlaceholderText
                  }
                >
                  {filterCountry
                    ? filterCity || tr("mosqueFinder.selectCity")
                    : tr("mosqueFinder.selectCountryFirst")}
                </Text>
                <Ionicons
                  name={showCityOptions ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
              {showCityOptions && (
                <ScrollView style={dynamicStyles.optionsList}>
                  {availableCities.map((city) => (
                    <TouchableOpacity
                      key={city}
                      style={dynamicStyles.optionItem}
                      onPress={() => {
                        setChosenFilters({ state: filterState, city });
                        setShowCityOptions(false);
                      }}
                    >
                      <Text style={dynamicStyles.optionText}>{city}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>

            <View style={dynamicStyles.filterButtonsRow}>
              <TouchableOpacity
                style={dynamicStyles.filterButton}
                onPress={() => {
                  setChosenFilters({ state: '', city: '' });
                  setShowStateOptions(false);
                  setShowCityOptions(false);
                }}
              >
                <Text style={dynamicStyles.filterButtonText}>{tr("actions.clear", { ns: 'common' })}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={dynamicStyles.filterButton}
                onPress={() => setShowFilterModal(false)}
              >
                <Text style={dynamicStyles.filterButtonText}>{tr("mosqueFinder.apply")}</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <ScrollView
        style={styles.mosquesList}
        ref={scrollViewRef}
      >
        {filteredMosques.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="location-outline" size={64} color={colors.textTertiary} />
            <Text style={dynamicStyles.emptyText}>{searchQuery.trim() || filterState || filterCity ? tr("mosqueFinder.noMosquesFound") : tr("directory.empty",{country:countryLabel(filterCountry,locale)})}</Text>
            <Text style={[dynamicStyles.emptyText, { marginTop: 15, fontSize: 14, textAlign: 'center', paddingHorizontal: 30, lineHeight: 22 }]}>{tr("about.visit")}{' '}
              <Text 
                style={{ color: colors.accent, textDecorationLine: 'underline' }}
                onPress={() => Linking.openURL('https://muslimsync.com')}
              >
                muslimsync.com
              </Text>
              {' '}{tr("mosqueFinder.andContactUsToAddYourMosque")}</Text>
          </View>
        ) : (
          <>
            {Object.entries(groupedByCity).map(([city, cityMosques]) => (
              <View key={city}>
                <Text style={dynamicStyles.cityHeader}>{city}</Text>
                {cityMosques.map((mosque) => (
                  <TouchableOpacity
                    key={mosque.id}
                    style={dynamicStyles.mosqueCard}
                    activeOpacity={0.8}
                    onPress={() =>
                      navigation.navigate('MosqueSchedule', { mosque })
                    }
                  >
                    <View style={styles.mosqueCardContent}>
                      <View style={dynamicStyles.mosqueIcon}>
                        <Ionicons name="location" size={28} color={colors.text} />
                      </View>
                      <View style={styles.mosqueInfo}>
                        <Text style={dynamicStyles.mosqueName}>{mosque.name}</Text>
                        <View style={styles.mosqueDetails}>
                          <Ionicons name="location-outline" size={14} color={colors.textSecondary} />
                          <Text style={dynamicStyles.mosqueAddress}>{mosque.address}</Text>
                        </View>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            ))}

            {hasMore && (
              <View style={{ paddingHorizontal: 0, paddingVertical: 10 }}>
                <TouchableOpacity
                  style={{
                    paddingVertical: 12,
                    borderRadius: 12,
                    backgroundColor: colors.cardSecondary,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  onPress={() => {
                    setMore(false); setPage(prev => prev + 1);
                    // After loading more, scroll to the end so the button stays at the bottom
                    setTimeout(() => {
                      if (scrollViewRef.current) {
                        scrollViewRef.current.scrollToEnd({ animated: true });
                      }
                    }, 0);
                  }}
                >
                  <Text style={{ color: colors.text, fontWeight: '600' }}>{tr("mosqueFinder.loadMoreMosques")}</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
      </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  heroInset: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 6 },
  searchIcon: {
    marginEnd: 10,
  },
  mosquesList: {
    flex: 1,
    padding: 20,
  },
  mosqueCardContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 15,
  },
  mosqueInfo: {
    flex: 1,
  },
  mosqueDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  directionsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderRadius: 10,
  },
  directionsButtonText: {
    fontSize: 14,
    fontWeight: '600',
    marginStart: 8,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
});

