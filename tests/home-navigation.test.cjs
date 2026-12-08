const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');
const React = require('react');
const { act, create } = require('react-test-renderer');
const core = require('@react-navigation/core');
const schedule = require('../src/utils/prayerSchedule.cjs');
const compass = require('../src/utils/qibla.cjs');
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '..');

// Use the real NavigationContainer, StackRouter, TabRouter and navigation hooks.
// Only the native navigator presentation and device/network I/O are replaced.
function fixture({ initialPlace = null, rtl = false, dark = false, failSave = false, needsLanguage = false, denyGPS = false, failPlaceSave = false, platform = 'ios', sensorState = 'missing' } = {}) {
  const cache = new Map(), storage = new Map(), states = new Map();
  const sensorListeners = new Map();
  const placeKey = '@prayer_place_v2';
  if (initialPlace) storage.set(placeKey, JSON.stringify(initialPlace));
  let saves = 0, monthSaves = 0, permissionRequests = 0, geocodingRequests = 0;
  let rejectPlaceSave = failPlaceSave, geocodingOffline = false;
  const Locale = React.createContext();
  function LocaleProvider({ children }) {
    const [needsChoice, setNeedsChoice] = React.useState(needsLanguage);
    const value = { locale: rtl ? 'ar' : 'en', isRTL: rtl, ready: true, needsChoice, finish: () => setNeedsChoice(false) };
    return React.createElement(Locale.Provider, { value }, children);
  }
  function LanguageChoice() {
    const { finish } = React.useContext(Locale);
    return React.createElement('TouchableOpacity', { testID: 'first-language', onPress: finish });
  }
  const translations = require('../i18n/locales/en/mobile.json');
  const common = require('../i18n/locales/en/common.json');
  const tr = (key, options) => key.split('.').reduce((v,k)=>v?.[k], options?.ns === 'common' ? common : translations) || key;
  function Navigator({ children, screenOptions, initialRouteName, ...rest }) {
    const isTab = React.Children.toArray(children).some(c=>c.props.name==='Home');
    const { state, descriptors, navigation, NavigationContent } = core.useNavigationBuilder(isTab ? core.TabRouter : core.StackRouter, {
      children, screenOptions, initialRouteName, ...rest,
    });
    states.set(isTab ? 'tabs' : state.routeNames.includes('HomeMain') ? 'home' : 'settings', state);
    return React.createElement(NavigationContent, null,
      isTab && state.routes.map(route=>React.createElement('TabButton', { key:route.key, name:route.name, onPress:()=>{
        const event=navigation.emit({type:'tabPress',target:route.key,canPreventDefault:true});
        if(!event.defaultPrevented)navigation.navigate(route.name);
      }})),
      // Keep tab stacks mounted, as the native tab navigator does.
      state.routes.filter((_,i)=>isTab || i===state.index).map(route=>React.createElement('Scene',{key:route.key},descriptors[route.key].render())));
  }
  const createNativeFreeNavigator = () => core.createNavigatorFactory(Navigator)();
  const native = {
    View:'View',Text:'Text',TextInput:'TextInput',ScrollView:'ScrollView',TouchableOpacity:'TouchableOpacity',Pressable:'Pressable',ActivityIndicator:'ActivityIndicator',
    Keyboard:{dismiss(){}},KeyboardAvoidingView:'KeyboardAvoidingView',Platform:{OS:platform},
    StyleSheet:{create:x=>x,hairlineWidth:1},Dimensions:{get:()=>({width:320,height:640})},I18nManager:{isRTL:false},
    useWindowDimensions:()=>({width:320,height:640}),
    AppState:{addEventListener:()=>({remove(){}})},Alert:{alert(){}},
  };
  function makeDay(date) {
    const times={Fajr:'06:00',Sunrise:'07:30',Dhuhr:'12:00',Asr:'14:30',Sunset:'16:30',Maghrib:'16:30',Isha:'18:00'};
    return {date,zone:'UTC',latitude:49.28,method:'Test method',prayers:Object.fromEntries(Object.entries(times).map(([name,wall])=>[name,{wall,time:Date.parse(date+'T'+wall+':00Z'),offset:0}]))};
  }
  function sensor(name) {
    return {
      async isAvailableAsync() {
        if (sensorState === 'fault') throw Error('Native sensor unavailable');
        return sensorState === 'available';
      },
      setUpdateInterval() {},
      addListener(listener) {
        sensorListeners.set(name, listener);
        return {remove() {sensorListeners.delete(name);}};
      },
    };
  }
  const mocks = {
    'react-native':native,'@expo/vector-icons':{Ionicons:'Icon',FontAwesome6:'Icon'},'expo-status-bar':{StatusBar:()=>null},
    'expo-sensors': {Accelerometer:sensor('accelerometer'),Magnetometer:sensor('magnetometer')},
    '@react-navigation/native':{...core,NavigationContainer:core.BaseNavigationContainer},
    '@react-navigation/stack':{createStackNavigator:createNativeFreeNavigator},
    '@react-navigation/bottom-tabs':{createBottomTabNavigator:createNativeFreeNavigator},
    'react-native-safe-area-context':{
      SafeAreaProvider:({children})=>children,
      useSafeAreaInsets:()=>({top:0,right:0,bottom:0,left:0}),
    },
    '@react-native-async-storage/async-storage': {
      getItem: async key => storage.get(key) ?? null,
      setItem: async (key, value) => {
        if (key === placeKey) {
          if (rejectPlaceSave) { rejectPlaceSave = false; throw Error('storage failed'); }
          saves++;
        }
        storage.set(key, value);
      },
      removeItem: async key => storage.delete(key),
      multiGet: async keys => keys.map(key => [key, storage.get(key) ?? null]),
      multiRemove: async keys => keys.forEach(key => storage.delete(key)),
    },
    'expo-location': {
      Accuracy: { Balanced: 3 },
      getForegroundPermissionsAsync: async () => ({ status: denyGPS ? 'denied' : 'granted' }),
      requestForegroundPermissionsAsync: async () => {
        permissionRequests++;
        return { status: denyGPS ? 'denied' : 'granted' };
      },
      getCurrentPositionAsync: async () => ({ coords: { latitude: 49.28, longitude: -123.12 } }),
      reverseGeocodeAsync: async () => [{ city: 'Vancouver' }],
    },
  };
  const theme = {
    useTheme: () => ({
      colors: load(path.join(root, 'src/theme/colors.js')).getColors(dark),
      isDark: dark,
      themeMode: dark ? 'dark' : 'light',
    }),
    ThemeProvider: ({children}) => children,
  };
  function load(file) {
    if(cache.has(file))return cache.get(file).exports;
    const module={exports:{}};cache.set(file,module);
    const {code}=babel.transformSync(fs.readFileSync(file,'utf8'),{filename:file,babelrc:false,configFile:false,plugins:['@babel/plugin-transform-modules-commonjs','@babel/plugin-transform-react-jsx']});
    function scopedRequire(name){
      if(mocks[name])return mocks[name];
      if(!name.startsWith('.'))return require(name);
      let resolved=path.resolve(path.dirname(file),name);
      if(!path.extname(resolved))resolved+=fs.existsSync(resolved+'.js')?'.js':'/index.js';
      if(resolved.endsWith('/context/ThemeContext.js') || resolved.endsWith('/hooks/useTheme.js'))return theme;
      if(resolved.endsWith('/context/LocaleContext.js'))return { useAppLocale: () => React.useContext(Locale), LocaleProvider };
      if(resolved.endsWith('/context/DirectoryCountry.js'))return {DirectoryCountryProvider:({children})=>children};
      if(resolved.endsWith('/utils/fontLoader.js'))return {loadArabicFonts:async()=>{}};
      if(resolved.endsWith('/utils/offlineContent.js'))return {readMonth:async()=>null,savePrayerMonth:async()=>{monthSaves++;if(failSave)throw Error('offline');}};
      if(resolved.endsWith('/utils/prayerSchedule.cjs'))return {...schedule,fetchDay:async(place,_method,date)=>{
        if (place.city === 'Invalid City') throw Error('Unknown city');
        return makeDay(date);
      }};
      if(resolved.endsWith('/i18n/index.js'))return {tr,prayerLabel:name=>name,formatDate:d=>d.toISOString().slice(0,10),formatNumber:String};
      if(resolved.endsWith('/components/LocalizedPrimitives.js'))return {LocalizedText:'Text',LocalizedTextInput:'TextInput',LocalizedSafeAreaView:'View'};
      if(resolved.endsWith('/screens/LanguageScreen.js'))return {default:LanguageChoice,__esModule:true};
      if(resolved.includes('/screens/')&&!/\/(PrayerTimesScreen|LocationSettingsScreen|MenuScreen|QiblaScreen)\.js$/.test(resolved))return {default:function PlaceholderScreen(){return null;},__esModule:true};
      if(/\.(cjs|json)$/.test(resolved))return require(resolved);
      return load(resolved);
    }
    const fetch = async url => {
      geocodingRequests++;
      if (geocodingOffline) throw Error('offline');
      const request = new URL(url);
      assert.equal(request.host, 'geocoding-api.open-meteo.com');
      const match = request.searchParams.get('name') === 'Dhaka, Dhaka Division' &&
        request.searchParams.get('countryCode') === 'BD';
      const results = match ? [{ name: 'Dhaka', country: 'Bangladesh', country_code: 'BD', admin1: 'Dhaka Division',
        latitude: 23.71, longitude: 90.4, timezone: 'Asia/Dhaka', feature_code: 'PPLC' }] : [];
      return { ok: true, json: async () => ({ results }) };
    };
    vm.runInThisContext(`(function(require,module,exports,fetch){${code}\n})`,{filename:file})(scopedRequire,module,module.exports,fetch);
    return module.exports;
  }
  return {load,states,sensorListeners,get place(){return JSON.parse(storage.get(placeKey) || 'null');},get saves(){return saves;},get monthSaves(){return monthSaves;},get permissionRequests(){return permissionRequests;},
    get geocodingRequests(){return geocodingRequests;},disconnectGeocoding(){geocodingOffline=true;},makeDay};
}
const texts = tree => tree.root.findAllByType('Text').map(n=>n.children.filter(c=>typeof c==='string').join('')).join('\n');
async function mountApp(f) {
  let tree;
  await act(async()=>{tree=create(React.createElement(f.load(path.join(root,'App.js')).default));});
  return tree;
}
const press = async node => {await act(async()=>{await node.props.onPress();});};
const pressTab = (tree,name)=>press(tree.root.findAllByType('TabButton').find(n=>n.props.name===name));
const activeName = state=>state.routes[state.index].name;

const configuredCities = {
  vancouver: {mode:'city',city:'Vancouver',country:'Canada',latitude:49.28,longitude:-123.12},
  dhaka: {mode:'city',city:'Dhaka',country:'Bangladesh',latitude:23.8103,longitude:90.4125},
};
const openQibla = tree => press(tree.root.findAllByType('TouchableOpacity').find(node =>
  node.findAllByType('Text').some(label => label.children.includes('Qibla'))));
const qiblaMarker = tree => Object.assign({}, ...tree.root.findByProps({testID:'qibla-marker'}).props.style);

test('Qibla opens and moves the saved location marker when GPS is denied and sensor startup fails',async()=>{
  const f=fixture({initialPlace:configuredCities.vancouver,denyGPS:true,platform:'android',sensorState:'fault'});
  const tree=await mountApp(f);
  try {
    await openQibla(tree);
    assert.equal(activeName(f.states.get('home')),'Qibla');
    assert.ok(tree.root.findByProps({testID:'qibla-arrow'}));
    assert.match(texts(tree),/Vancouver, Canada/);
    assert.match(texts(tree),/live compass is unavailable/);
    assert.ok(qiblaMarker(tree).left > 138,'Vancouver is east of true north');
    const {savePlace} = f.load(path.join(root,'src/utils/prayerPreferences.js'));
    await act(async()=>await savePlace(configuredCities.dhaka));
    assert.match(texts(tree),/Dhaka, Bangladesh/);
    assert.ok(qiblaMarker(tree).left < 138,'Dhaka is west of true north');
    assert.equal(f.permissionRequests,0);
    assert.equal(f.sensorListeners.size,0);
  } finally { await act(async()=>tree.unmount()); }
});

test('Qibla aligns from Android sensors without location permission and follows a turn smoothly',async t=>{
  const initialPlace = configuredCities.vancouver;
  const f=fixture({initialPlace,denyGPS:true,platform:'android',sensorState:'available'});
  const previousRequest = global.requestAnimationFrame, previousCancel = global.cancelAnimationFrame;
  let frame;
  global.requestAnimationFrame = callback => { frame = callback; return 1; };
  global.cancelAnimationFrame = () => { frame = null; };
  t.after(() => {
    global.requestAnimationFrame = previousRequest;
    global.cancelAnimationFrame = previousCancel;
  });
  const tree=await mountApp(f);
  try {
    await openQibla(tree);
    const {bearing}=compass.directionToKaaba(initialPlace.latitude,initialPlace.longitude);
    const magneticBearing=(bearing-compass.magneticDeclination(initialPlace))*Math.PI/180;
    const emitField = angle => f.sensorListeners.get('magnetometer')({
      x:-25*Math.sin(angle),y:25*Math.cos(angle),z:-40,
    });
    await act(async()=>{
      f.sensorListeners.get('accelerometer')({x:0,y:0,z:1});
      emitField(magneticBearing);
    });
    assert.match(texts(tree),/Facing the Qibla/);
    assert.ok(Math.abs(qiblaMarker(tree).left - 138) < 0.01);
    await act(async()=>{
      emitField(magneticBearing + Math.PI/6);
      frame(0);
      frame(80);
    });
    assert.ok(qiblaMarker(tree).left < 138 && qiblaMarker(tree).left > 80);
    await act(async()=>frame(160));
    assert.ok(Math.abs(qiblaMarker(tree).left - 77.5) < 0.01);
    assert.doesNotMatch(texts(tree),/Facing the Qibla/);
    assert.equal(f.permissionRequests,0);
  } finally { await act(async()=>tree.unmount()); }
  assert.equal(f.sensorListeners.size,0);
});

test('Qibla reuses verified coordinates offline for cities saved by earlier app versions',async()=>{
  const initialPlace={mode:'city',city:'Dhaka',country:'Bangladesh',state:'Dhaka Division'};
  const f=fixture({initialPlace,denyGPS:true,platform:'android'});
  let tree=await mountApp(f);
  let marker;
  try {
    await openQibla(tree);
    marker=qiblaMarker(tree);
    assert.ok(marker.left < 138);
    assert.equal(f.geocodingRequests,1);
  } finally { await act(async()=>tree.unmount()); }
  f.disconnectGeocoding();
  tree=await mountApp(f);
  try {
    await openQibla(tree);
    assert.deepEqual(qiblaMarker(tree),marker);
    assert.equal(f.geocodingRequests,1);
    assert.equal(f.permissionRequests,0);
  } finally { await act(async()=>tree.unmount()); }
});

test('new installs choose a language, then save a location before Home mounts',async()=>{
  const f=fixture({needsLanguage:true}),tree=await mountApp(f);
  try {
    assert.equal(tree.root.findAllByProps({testID:'location-onboarding'}).length,0);
    assert.equal(tree.root.findAllByType('TabButton').length,0);
    await press(tree.root.findByProps({testID:'first-language'}));
    assert.ok(tree.root.findByProps({testID:'location-onboarding'}));
    assert.equal(tree.root.findAllByType('TabButton').length,0);
    assert.equal(f.permissionRequests,0);
    await press(tree.root.findByProps({testID:'location-use-device'}));
    assert.equal(f.permissionRequests,1);
    assert.equal(f.saves,1);
    assert.equal(activeName(f.states.get('home')),'HomeMain');
    assert.match(texts(tree),/Vancouver/);
    assert.ok(tree.root.findByProps({testID:'prayer-start-Fajr'}));
    await press(tree.root.findByProps({testID:'prayer-city'}));
    assert.equal(activeName(f.states.get('home')),'Location');
    await press(tree.root.findByProps({testID:'location-use-device'}));
    assert.equal(activeName(f.states.get('home')),'HomeMain');
    await pressTab(tree,'Settings');
    assert.equal(activeName(f.states.get('settings')),'SettingsMain');
    const location=tree.root.findAllByType('TouchableOpacity').find(n=>n.findAllByType('Text').some(t=>t.children.includes('Location')));
    await press(location);
    assert.equal(activeName(f.states.get('settings')),'Location');
    await pressTab(tree,'Home');
    await pressTab(tree,'Settings');
    assert.equal(activeName(f.states.get('settings')),'SettingsMain');
  } finally {await act(async()=>tree.unmount());}
});

test('revoked GPS and an unknown city keep onboarding open until a city is verified and saved',async()=>{
  const f=fixture({initialPlace:{mode:'gps',latitude:49.28,longitude:-123.12},denyGPS:true,failPlaceSave:true});
  const tree=await mountApp(f);
  const input=(part,value)=>act(async()=>tree.root.findByProps({testID:'location-'+part+'-input'}).props.onChangeText(value));
  try {
    assert.ok(tree.root.findByProps({testID:'location-onboarding'}));
    assert.equal(f.permissionRequests,0);
    await press(tree.root.findByProps({testID:'location-use-device'}));
    assert.equal(f.permissionRequests,1);
    assert.match(texts(tree),/Failed to get location/);
    await input('city','Invalid City');
    await input('country','Bangladesh');
    await press(tree.root.findByProps({testID:'location-use-city'}));
    assert.match(texts(tree),/No verified timetable/);
    assert.equal(f.saves,0);
    await input('city',' Dhaka ');
    await input('state','Dhaka Division');
    await press(tree.root.findByProps({testID:'location-use-city'}));
    assert.match(texts(tree),/Failed to update location/);
    assert.equal(tree.root.findAllByType('TabButton').length,0);
    await press(tree.root.findByProps({testID:'location-use-city'}));
    assert.deepEqual(f.place, {
      mode: 'city', city: 'Dhaka', state: 'Dhaka Division', country: 'Bangladesh', label: 'Dhaka, Dhaka Division, Bangladesh',
      latitude: 23.71, longitude: 90.4, timezonestring: 'Asia/Dhaka',
      area: { countryCode: 'BD', countryName: 'Bangladesh', state: 'Dhaka Division', city: 'Dhaka' },
    });
    assert.match(texts(tree),/Dhaka, Dhaka Division, Bangladesh/);
    assert.equal(f.permissionRequests,1);
  }finally{await act(async()=>tree.unmount());}
  const reopened=await mountApp(f);
  try {
    assert.equal(reopened.root.findAllByProps({testID:'location-onboarding'}).length,0);
    assert.equal(activeName(f.states.get('home')),'HomeMain');
  }finally{await act(async()=>reopened.unmount());}
});

test('home shows five separate start/end pairs and three restricted intervals in both directions',async()=>{
  for(const rtl of [false,true]){
    const f=fixture({initialPlace:{mode:'city',city:'Dhaka',country:'Bangladesh',label:'Dhaka, Bangladesh'},rtl});
    const tree=await mountApp(f);
    try{
      for(const name of schedule.NAMES){
        const start=tree.root.findByProps({testID:'prayer-start-'+name});
        const end=tree.root.findByProps({testID:'prayer-end-'+name});
        assert.notEqual(start.children.join(''),'—');assert.notEqual(end.children.join(''),'—');
        assert.notEqual(start.children.join(''),end.children.join(''));
      }
      assert.match(tree.root.findByProps({testID:'prayer-end-Isha'}).children.join(''),/\(\+1\)/);
      for(const name of ['sunrise','zenith','sunset']){
        assert.notEqual(tree.root.findByProps({testID:'prayer-start-'+name}).children.join(''),'—');
        assert.notEqual(tree.root.findByProps({testID:'prayer-end-'+name}).children.join(''),'—');
      }
      assert.match(texts(tree),/Dhaka, Bangladesh/);
      const offline=tree.root.findByType('Pressable');
      assert.equal(offline.findAllByType('Text').length,0,'offline saving uses only the toolbar icon');
      await press(offline);assert.equal(f.monthSaves,1);
    }finally{await act(async()=>tree.unmount());}
  }
});

test('a failed offline save restores the action for retry',async()=>{
  const f=fixture({initialPlace:{mode:'city',city:'Vancouver',country:'Canada',label:'Vancouver'},failSave:true}),tree=await mountApp(f);
  try{
    await press(tree.root.findByType('Pressable'));
    assert.equal(tree.root.findByType('Pressable').props.disabled,false);
    await press(tree.root.findByType('Pressable'));
    assert.equal(f.monthSaves,2);
  }finally{await act(async()=>tree.unmount());}
});

test('current prayer is called out at home, including overnight and restricted intervals',async(t)=>{
  const mockNow = t.mock.method(Date,'now',()=>Date.parse('2026-12-18T16:29:00Z'));
  const location = {mode:'city',city:'Vancouver',country:'Canada',label:'Vancouver'};
  const f=fixture({initialPlace:location});
  let tree=await mountApp(f);
  try {
    const row=name=>tree.root.findByProps({testID:'prayer-row-'+name});
    assert.deepEqual(row('Asr').props.accessibilityState,{selected:true});
    assert.deepEqual(row('sunset').props.accessibilityState,{selected:true});
    const banner=tree.root.findByProps({testID:'current-prayer'});
    assert.match(banner.findAllByType('Text').map(node=>node.children.join('')).join(' '),/Current prayer Asr/);
    await press(tree.root.findByProps({testID:'prayer-previous-day'}));
    assert.equal(tree.root.findAllByProps({testID:'current-prayer'}).length,0);
    assert.equal(row('Asr').props.accessibilityState,undefined);
  }finally{await act(async()=>tree.unmount());}
  mockNow.mock.mockImplementation(()=>Date.parse('2026-12-18T01:00:00Z'));
  tree=await mountApp(f);
  try {
    const banner=tree.root.findByProps({testID:'current-prayer'});
    assert.match(banner.findAllByType('Text').map(node=>node.children.join('')).join(' '),/Current prayer Isha/);
    assert.equal(tree.root.findByProps({testID:'prayer-row-Isha'}).props.accessibilityState,undefined,
      'the row for the upcoming Isha must not be highlighted while the previous Isha is current');
  }finally{await act(async()=>tree.unmount());}
  mockNow.mock.mockImplementation(()=>Date.parse('2026-12-18T07:31:00Z'));
  tree=await mountApp(f);
  try {
    assert.equal(tree.root.findAllByProps({testID:'current-prayer'}).length,0);
    assert.deepEqual(tree.root.findByProps({testID:'prayer-row-sunrise'}).props.accessibilityState,{selected:true});
  }finally{await act(async()=>tree.unmount());}
});

test('home uses the shared navy palette and keeps active intervals readable in both themes and directions',async(t)=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-18T16:29:00Z'));
  const location = {mode:'city',city:'Vancouver',country:'Canada',label:'Vancouver'};
  const style = node => Object.assign({},...[node.props.style].flat(Infinity));
  const luminance = hex => {
    const values = hex.slice(1).match(/.{2}/g).map(x=>parseInt(x,16) / 255)
      .map(value=>value<=0.04045 ? value/12.92 : ((value+0.055)/1.055)**2.4);
    return values[0]*0.2126+values[1]*0.7152+values[2]*0.0722;
  };
  const contrast = (a,b) => {
    const [lo,hi]=[luminance(a),luminance(b)].sort((i,j)=>i-j);
    return (hi+0.05)/(lo+0.05);
  };
  for(const dark of [false,true]){
    for(const rtl of [false,true]){
      const f=fixture({initialPlace:location,dark,rtl});
      const tree=await mountApp(f);
      const colors=f.load(path.join(root,'src/theme/colors.js')).getColors(dark);
      try{
        assert.ok(tree.root.findAll(node=>style(node).backgroundColor===colors.hero.background).length>0);
        const active=tree.root.findByProps({testID:'prayer-row-Asr'});
        const caution=tree.root.findByProps({testID:'prayer-row-sunset'});
        assert.equal(style(active).backgroundColor,colors.accentSoft);
        assert.equal(style(caution).backgroundColor,colors.cautionSoft);
        assert.notEqual(colors.accentSoft,colors.cautionSoft);
        assert.ok(contrast(colors.accent,colors.accentSoft)>=4.5);
        assert.ok(contrast(colors.onAccent,colors.accent)>=4.5);
        assert.ok(contrast(colors.caution,colors.cautionSoft)>=4.5);
        assert.ok(contrast(colors.onCaution,colors.caution)>=4.5);
        assert.ok(contrast(colors.hero.text,colors.hero.background)>=4.5);
        assert.ok(contrast(colors.hero.muted,colors.hero.background)>=4.5);
        assert.ok(contrast(colors.hero.highlight,colors.hero.background)>=4.5);
        assert.ok(contrast(colors.textSecondary,colors.card)>=4.5);
        assert.ok(tree.root.findAllByType('TabButton').some(tab=>tab.props.name==='Dua'));
      }finally{await act(async()=>tree.unmount());}
    }
  }
});
