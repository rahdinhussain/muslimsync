import { DirectoryCountryProvider } from './src/context/DirectoryCountry';
import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { View, ActivityIndicator, I18nManager, StyleSheet } from 'react-native';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { loadArabicFonts } from './src/utils/fontLoader';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocaleProvider, useAppLocale } from './src/context/LocaleContext';
import { tr } from './src/i18n';
import LanguageScreen from './src/screens/LanguageScreen';
import { readUsablePrayerPlace } from './src/utils/prayerPreferences';
import DuaIcon from './src/components/DuaIcon';

// Screens
import PrayerTimesScreen from './src/screens/PrayerTimesScreen';
import QuranScreen from './src/screens/QuranScreen';
import DhikrScreen from './src/screens/DhikrScreen';
import DuaScreen from './src/screens/DuaScreen';
import MosqueFinderScreen from './src/screens/MosqueFinderScreen';
import MosqueScheduleScreen from './src/screens/MosqueScheduleScreen';
import MenuScreen from './src/screens/MenuScreen';
import AboutScreen from './src/screens/AboutScreen';
import ThemeScreen from './src/screens/ThemeScreen';
import PrayerTimeCalculationScreen from './src/screens/PrayerTimeCalculationScreen';
import HelpSupportScreen from './src/screens/HelpSupportScreen';
import QiblaScreen from './src/screens/QiblaScreen';
import LocationSettingsScreen from './src/screens/LocationSettingsScreen';

import BooksScreen from './src/screens/BooksScreen';
import BookReaderScreen from './src/screens/BookReaderScreen';

const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

const tabIcons = {
  Home: 'home',
  Quran: 'book',
  Dhikr: 'heart',
  Mosques: 'location',
  Settings: 'settings',
};

const navigationStyles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 5 },
  label: { fontSize: 10, fontWeight: '600', marginTop: 2, marginHorizontal: 2 },
  icon: { width: 40, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
});

function HomeStack() {
  const { isRTL } = useAppLocale();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        gestureDirection: isRTL === I18nManager.isRTL ? 'horizontal' : 'horizontal-inverted',
        cardStyle: { direction: isRTL ? 'rtl' : 'ltr' },
      }}
    >
      <Stack.Screen 
        name="HomeMain" 
        component={PrayerTimesScreen}
      />
      <Stack.Screen 
        name="Qibla" 
        component={QiblaScreen}
      />
      <Stack.Screen name="Location" component={LocationSettingsScreen} />
      <Stack.Screen name="PrayerTimeCalculation" component={PrayerTimeCalculationScreen} />
    </Stack.Navigator>
  );
}

function MosqueStack() {
  const { isRTL } = useAppLocale();
  return (
    <DirectoryCountryProvider>
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        gestureDirection: isRTL === I18nManager.isRTL ? 'horizontal' : 'horizontal-inverted',
        cardStyle: { direction: isRTL ? 'rtl' : 'ltr' },
      }}
    >
      <Stack.Screen 
        name="MosqueFinder" 
        component={MosqueFinderScreen}
      />
      <Stack.Screen 
        name="MosqueSchedule" 
        component={MosqueScheduleScreen}
      />
    </Stack.Navigator>
    </DirectoryCountryProvider>
  );
}

function SettingsStack() {
  const { isRTL } = useAppLocale();
  return (
    <Stack.Navigator initialRouteName="SettingsMain"
      screenOptions={{
        headerShown: false,
        gestureDirection: isRTL === I18nManager.isRTL ? 'horizontal' : 'horizontal-inverted',
        cardStyle: { direction: isRTL ? 'rtl' : 'ltr' },
      }}
    >
      <Stack.Screen 
        name="SettingsMain" 
        component={MenuScreen}
      />
      <Stack.Screen 
        name="Theme" 
        component={ThemeScreen}
      />
      <Stack.Screen name="Books" component={BooksScreen} />
      <Stack.Screen name="BookReader" component={BookReaderScreen} />
      <Stack.Screen name="Language" component={LanguageScreen} />
      <Stack.Screen 
        name="Location" 
        component={LocationSettingsScreen}
      />
      <Stack.Screen 
        name="PrayerTimeCalculation" 
        component={PrayerTimeCalculationScreen}
      />
      <Stack.Screen 
        name="About" 
        component={AboutScreen}
      />
      <Stack.Screen 
        name="HelpSupport" 
        component={HelpSupportScreen}
      />
    </Stack.Navigator>
  );
}

function AppContent() {
  const { isDark, colors, themeMode } = useTheme();
  const { isRTL } = useAppLocale();
  const { bottom, left, right } = useSafeAreaInsets();
  
  return (
    <NavigationContainer
      theme={{
        dark: isDark,
        colors: {
          primary: colors.accent,
          background: colors.background,
          card: colors.card,
          text: colors.text,
          border: colors.borderVisible,
          notification: colors.accent,
        },
      }}
    >
      <Tab.Navigator
        key={themeMode} // Force re-render when theme changes
        screenOptions={({ route }) => ({
          tabBarIcon: ({ focused, color, size }) => (
            <View testID={route.name === 'Dua' ? 'dua-tab-icon' : undefined}
              accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
              style={[navigationStyles.icon, focused && { backgroundColor: colors.accentSoft }]}>
              {route.name === 'Dua'
                ? <DuaIcon size={Math.min(size, 20)} color={color} />
                : <Ionicons name={tabIcons[route.name] + (focused ? '' : '-outline')}
                    size={Math.min(size, 21)} color={color} />}
            </View>
          ),
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.textSecondary,
          tabBarLabelStyle: navigationStyles.label,
          tabBarStyle: [
            navigationStyles.bar,
            {
              height: 60 + bottom,
              paddingBottom: 6 + bottom,
              paddingHorizontal: 8 + Math.max(left, right),
              backgroundColor: colors.card,
              borderTopColor: colors.borderVisible,
              direction: isRTL ? 'rtl' : 'ltr',
            },
          ],
          headerShown: false,
        })}
      >
        <Tab.Screen 
          name="Home" 
          component={HomeStack}
          options={{ tabBarLabel: tr('navigation.home', { ns: 'common' }) }}
        />
        <Tab.Screen 
          name="Quran" 
          component={QuranScreen}
          options={{ tabBarLabel: tr('navigation.quran', { ns: 'common' }) }}
        />
        <Tab.Screen 
          name="Dhikr" 
          component={DhikrScreen}
          options={{ tabBarLabel: tr('navigation.dhikr', { ns: 'common' }) }}
        />
        <Tab.Screen 
          name="Dua" 
          component={DuaScreen}
          options={{ tabBarLabel: tr('navigation.duas', { ns: 'common' }) }}
        />
        <Tab.Screen 
          name="Mosques" 
          component={MosqueStack}
          options={{ tabBarLabel: tr('navigation.mosques', { ns: 'common' }) }}
        />
        <Tab.Screen 
          name="Settings" 
          component={SettingsStack}
          listeners={({ navigation }) => ({
            tabPress: event => {
              event.preventDefault();
              navigation.navigate('Settings', { screen: 'SettingsMain', initial: false });
            },
          })}
          options={{ tabBarLabel: tr('navigation.settings', { ns: 'common' }) }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

function LocalizedApp() {
  const { ready, needsChoice, isRTL } = useAppLocale();
  const { colors, isDark } = useTheme();
  const [hasLocation, setHasLocation] = useState(null);

  useEffect(() => {
    if (!ready || needsChoice) return;
    let active = true;
    readUsablePrayerPlace().then(place => {
      if (active) setHasLocation(Boolean(place));
    }).catch(() => {
      if (active) setHasLocation(false);
    });
    return () => { active = false; };
  }, [ready, needsChoice]);

  if (!ready || (!needsChoice && hasLocation === null)) {
    return <View style={{ flex: 1, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.text} /></View>;
  }
  // Direction belongs to the chosen app language. Explicit subtree direction
  // avoids forcing a global native RTL flag or requiring an application restart.
  return (
    <View style={{ flex: 1, direction: isRTL ? 'rtl' : 'ltr' }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {needsChoice && <LanguageScreen onboarding />}
      {!needsChoice && !hasLocation && <LocationSettingsScreen onComplete={() => setHasLocation(true)} />}
      {!needsChoice && hasLocation && <AppContent />}
    </View>
  );
}

export default function App() {
  const [fontsLoaded, setFontsLoaded] = useState(false);

  useEffect(() => {
    loadArabicFonts().then(() => {
      setFontsLoaded(true);
    });
  }, []);

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <LocaleProvider>
          <LocalizedApp />
        </LocaleProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
