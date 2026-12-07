import { LocalizedSafeAreaView as SafeAreaView } from '../components/LocalizedPrimitives';
import { LocalizedText as Text } from '../components/LocalizedPrimitives';
import { ScreenIntro, ScreenIntroAction } from '../components/ScreenIntro';
import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, AppState } from 'react-native';

import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../hooks/useTheme';
import { tr, formatNumber } from '../i18n';
import { useAppLocale } from '../context/LocaleContext';




export default function DhikrScreen() {
  const { isRTL } = useAppLocale();

const DHIKR_CATEGORIES = [
  {
    id: 'morning',
    title: tr("dhikr.morningDhikr"),
    icon: 'sunny-outline',
    dhikrs: [
      { id: 1, text: 'Subhanallah', arabic: 'سُبْحَانَ اللَّهِ', count: 33 },
      { id: 2, text: 'Alhamdulillah', arabic: 'الْحَمْدُ لِلَّهِ', count: 33 },
      { id: 3, text: 'Allahu Akbar', arabic: 'اللَّهُ أَكْبَرُ', count: 33 },
      { id: 4, text: 'La ilaha illa Allah', arabic: 'لَا إِلَٰهَ إِلَّا اللَّهُ', count: 100 },
    ],
  },
  {
    id: 'evening',
    title: tr("dhikr.eveningDhikr"),
    icon: 'moon-outline',
    dhikrs: [
      { id: 5, text: 'Subhanallah', arabic: 'سُبْحَانَ اللَّهِ', count: 33 },
      { id: 6, text: 'Alhamdulillah', arabic: 'الْحَمْدُ لِلَّهِ', count: 33 },
      { id: 7, text: 'Allahu Akbar', arabic: 'اللَّهُ أَكْبَرُ', count: 33 },
      { id: 8, text: 'Astaghfirullah', arabic: 'أَسْتَغْفِرُ اللَّه', count: 100 },
    ],
  },
  {
    id: 'general',
    title: tr("dhikr.generalDhikr"),
    icon: 'heart-outline',
    dhikrs: [
      { id: 9, text: 'Subhanallah wa Bihamdihi', arabic: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ', count: 100 },
      { id: 10, text: 'La hawla wa la quwwata illa billah', arabic: 'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ', count: 100 },
      { id: 11, text: 'Hasbunallahu wa ni\'mal wakeel', arabic: 'حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ', count: 100 },
    ],
  },
];

  const { colors } = useTheme();
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedDhikr, setSelectedDhikr] = useState(null);
  const [counts, setCounts] = useState({});

  const latest = React.useRef({});
  const timer = React.useRef();
  const dirty = React.useRef(false);
  const queue = React.useRef(Promise.resolve());
  const hydrated = React.useRef(false);
  const pending = React.useRef([]);
  const flush = React.useCallback(() => {
    clearTimeout(timer.current);
    if (!hydrated.current || !dirty.current) return;
    dirty.current=false;
    const data=JSON.stringify(latest.current);
    queue.current=queue.current.catch(() => {}).then(() => AsyncStorage.setItem('dhikr_counts',data)).catch(() => {dirty.current=true;});
  }, []);
  React.useEffect(() => {
    let mounted=true;
    AsyncStorage.getItem('dhikr_counts').then(s => JSON.parse(s || '{}')).catch(() => ({})).then(saved => {
      for (const [id,reset] of pending.current) saved[id]=reset ? 0 : (saved[id] || 0)+1;
      pending.current=[]; latest.current=saved; hydrated.current=true;
      if (mounted) setCounts(saved);
      flush();
    });
    const sub=AppState.addEventListener('change',s => {if(s!=='active') flush();});
    return () => {mounted=false;sub.remove();flush();};
  }, [flush]);
  useFocusEffect(React.useCallback(() => flush, [flush]));
  const change = (id,reset) => {
    if (!hydrated.current) pending.current.push([id,reset]);
    latest.current={...latest.current,[id]:reset ? 0 : (latest.current[id] || 0)+1};
    dirty.current=true;setCounts(latest.current);
    clearTimeout(timer.current);timer.current=setTimeout(flush,300);
  };
  const incrementCount = id => change(id,false);
  const resetCount = id => change(id,true);

  const dynamicStyles = StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    container: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    categoryCard: {
      backgroundColor: colors.card,
      borderRadius: 20,
      padding: 14,
      marginBottom: 9,
      alignItems: 'flex-start',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderVisible,
    },
    categoryIconContainer: {
      width: 42,
      height: 42,
      borderRadius: 12,
      backgroundColor: colors.accentSoft,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 8,
    },
    categoryTitle: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colors.text,
      marginBottom: 5,
    },
    categoryCount: {
      fontSize: 14,
      color: colors.textSecondary,
    },
    dhikrCard: {
      flexDirection: 'row',
      backgroundColor: colors.card,
      borderRadius: 15,
      padding: 14,
      marginBottom: 9,
      alignItems: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderVisible,
    },
    dhikrCardText: {
      fontSize: 18,
      fontWeight: '600',
      color: colors.text,
      marginBottom: 5,
    },
    dhikrCardArabic: {
      writingDirection: 'rtl',
      fontSize: 16,
      color: colors.text,
      marginBottom: 5,
    },
    dhikrCardCount: {
      fontSize: 14,
      color: colors.textSecondary,
    },
    dhikrCardCurrentCount: {
      fontSize: 24,
      fontWeight: 'bold',
      color: colors.text,
      marginEnd: 10,
    },
    counterCircle: {
      width: 200,
      height: 200,
      borderRadius: 100,
      backgroundColor: colors.card,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 30,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderVisible,
    },
    counterText: {
      fontSize: 48,
      fontWeight: 'bold',
      color: colors.text,
    },
    counterTarget: {
      fontSize: 18,
      color: colors.textSecondary,
      marginTop: 5,
    },
    progressBar: {
      width: '80%',
      height: 10,
      backgroundColor: colors.borderVisible,
      borderRadius: 5,
      overflow: 'hidden',
    },
    counterButton: {
      width: '80%',
      padding: 20,
      borderRadius: 15,
      alignItems: 'center',
      marginBottom: 15,
    },
    counterButtonText: {
      color: colors.onAccent,
      fontSize: 18,
      fontWeight: 'bold',
      marginTop: 5,
    },
    resetButton: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 15,
      borderRadius: 15,
      borderWidth: 0,
    },
    resetButtonText: {
      fontSize: 16,
      fontWeight: '600',
      marginStart: 8,
    },
  });

  if (selectedDhikr) {
    const currentCount = counts[selectedDhikr.id] || 0;
    const progress = (currentCount / selectedDhikr.count) * 100;

    return (
      <SafeAreaView style={dynamicStyles.safeArea} edges={['top']}>
        <ScrollView style={dynamicStyles.container} contentContainerStyle={styles.scroll}>
          <View style={styles.content}>
            <ScreenIntro title={selectedDhikr.text} subtitle={selectedDhikr.arabic} subtitleDirection="rtl" leading={
              <ScreenIntroAction icon={isRTL ? 'arrow-forward' : 'arrow-back'} label={tr('library.back')} onPress={() => setSelectedDhikr(null)} />
            } />
            <View style={styles.counterContainer}>
              <View style={dynamicStyles.counterCircle}>
                <Text style={dynamicStyles.counterText}>{formatNumber(currentCount)}</Text>
                <Text style={dynamicStyles.counterTarget}>/ {formatNumber(selectedDhikr.count)}</Text>
              </View>
              <View style={dynamicStyles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${progress}%`, backgroundColor: colors.accent },
                  ]}
                />
              </View>
            </View>

            <View style={styles.counterActions}>
              <TouchableOpacity
                style={[dynamicStyles.counterButton, { backgroundColor: colors.accent }]} accessibilityRole="button"
                onPress={() => incrementCount(selectedDhikr.id)}
              >
                <Ionicons name="add" size={28} color={colors.onAccent} />
                <Text style={dynamicStyles.counterButtonText}>{tr("dhikr.count")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={dynamicStyles.resetButton} accessibilityRole="button"
                onPress={() => resetCount(selectedDhikr.id)}
              >
                <Ionicons name="refresh" size={24} color={colors.text} />
                <Text style={[dynamicStyles.resetButtonText, { color: colors.text }]}>{tr("actions.reset", { ns: 'common' })}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (selectedCategory) {
    return (
      <SafeAreaView style={dynamicStyles.safeArea} edges={['top']}>
        <ScrollView style={dynamicStyles.container} contentContainerStyle={styles.scroll}>
          <View style={styles.content}>
            <ScreenIntro title={DHIKR_CATEGORIES.find(category => category.id === selectedCategory.id)?.title || selectedCategory.title}
              leading={<ScreenIntroAction icon={isRTL ? 'arrow-forward' : 'arrow-back'} label={tr('library.back')} onPress={() => setSelectedCategory(null)} />} />
            {selectedCategory.dhikrs.map((dhikr) => {
              const currentCount = counts[dhikr.id] || 0;
              return (
                <TouchableOpacity
                  key={dhikr.id}
                  style={dynamicStyles.dhikrCard} accessibilityRole="button"
                  onPress={() => setSelectedDhikr(dhikr)}
                >
                  <View style={styles.dhikrCardContent}>
                    <Text style={dynamicStyles.dhikrCardText}>{dhikr.text}</Text>
                    <Text style={dynamicStyles.dhikrCardArabic}>{dhikr.arabic}</Text>
                    <Text style={dynamicStyles.dhikrCardCount}>{tr("dhikr.targetValue", { value1: dhikr.count })}</Text>
                  </View>
                  <View style={styles.dhikrCardProgress}>
                    <Text style={dynamicStyles.dhikrCardCurrentCount}>{formatNumber(currentCount)}</Text>
                    <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={24} color={colors.text} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={dynamicStyles.safeArea} edges={['top']}>
      <ScrollView style={dynamicStyles.container} contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <ScreenIntro title={tr('navigation.dhikr', { ns: 'common' })} subtitle={tr('dhikr.rememberAllahAndCountYourBlessings')} />
          {DHIKR_CATEGORIES.map((category) => (
            <TouchableOpacity
              key={category.id}
              style={dynamicStyles.categoryCard} accessibilityRole="button"
              onPress={() => setSelectedCategory(category)}
            >
              <View style={dynamicStyles.categoryIconContainer}>
                <Ionicons name={category.icon} size={23} color={colors.accent} />
              </View>
              <Text style={dynamicStyles.categoryTitle}>{category.title}</Text>
              <Text style={dynamicStyles.categoryCount}>{tr("dhikr.valueDhikrs", { value1: category.dhikrs.length })}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 24 },
  content: { alignSelf: 'center', width: '100%', maxWidth: 620, gap: 10 },
  dhikrCardContent: {
    flex: 1,
  },
  dhikrCardProgress: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  counterContainer: {
    alignItems: 'center',
    padding: 16,
  },
  progressFill: {
    height: '100%',
    borderRadius: 5,
  },
  counterActions: {
    paddingHorizontal: 16,
    alignItems: 'center',
  },
});

