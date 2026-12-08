const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const babel = require('@babel/core');
const React = require('react');
const {act,create} = require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

const root = path.resolve(__dirname,'..');
function load(file,mocks) {
  const filename=path.join(root,file);
  const {code}=babel.transformSync(fs.readFileSync(filename,'utf8'),{filename,babelrc:false,configFile:false,
    plugins:['@babel/plugin-transform-modules-commonjs','@babel/plugin-transform-react-jsx']});
  const mod={exports:{}};
  const requireFromSource = createRequire(filename);
  new Function('module','exports','require',code)(mod,mod.exports,id=>Object.hasOwn(mocks,id)?mocks[id]:requireFromSource(id));
  return mod.exports;
}

test('a registered country scopes the first page, facets and screens across account changes',async t=>{
  const oldFetch=global.fetch;
  t.after(()=>{global.fetch=oldFetch;});
  let listener,resolveCountry;
  const calls=[],facets=[],countries=[],session=(id)=>({user:{id},access_token:id});
  const storage={getItem:async()=>null,setItem:async()=>{},removeItem:async()=>{}};
  const supabase={
    auth:{onAuthStateChange(cb){listener=cb;return {data:{subscription:{unsubscribe(){}}}};},getSession:async()=>({data:{session:session('bd-account')}})},
    from(table){assert.equal(table,'directory_mosque_locations');const q={
      select(){return this;},eq(key,c){assert.equal(key,'country_code');facets.push(c);return this;},order(){return this;},range:async()=>({data:[]})};return q;},
    rpc(name,args){assert.equal(name,'search_mosques');calls.push(args);return {abortSignal:async()=>({data:args.country_filter==='CA'?[{id:'ca1',name:'Canadian mosque',state:'BC',city:'Burnaby',country_code:'CA'}]:[]})};}
  };
  global.fetch=async (_url,opts)=>{
    countries.push({token:opts.headers.Authorization,...JSON.parse(opts.body)});
    const answer=await new Promise(resolve=>{resolveCountry=resolve;});
    return {ok:true,json:async()=>({country:answer})};
  };
  const primitives={LocalizedText:'text',LocalizedTextInput:'input',LocalizedSafeAreaView:'safe'};
  const mocks={react:React,'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})},FlatList:'flat',
    StyleSheet:{create:x=>x},View:'view',ScrollView:'scroll',Modal:'modal',TouchableOpacity:'touch',ActivityIndicator:'spinner'},
    '@react-navigation/native':{useIsFocused:()=>true,useNavigation:()=>({})},'expo-localization':{getLocales:()=>[{regionCode:'CA'}]},
    '@expo/vector-icons':{Ionicons:'icon'},'@react-native-async-storage/async-storage':storage,
    '../hooks/useTheme':{useTheme:()=>({colors:{},isDark:false})},'../i18n':{tr:(k,opt)=>opt?.country?k+' '+opt.country:k},
    '../components/LocalizedPrimitives':primitives,
    '../components/ScreenIntro':{ScreenIntro:({title,subtitle})=>React.createElement('view',null,
      React.createElement('text',null,title),React.createElement('text',null,subtitle))},
    './LocaleContext':{useAppLocale:()=>({locale:'en'})},
    '../context/LocaleContext':{useAppLocale:()=>({locale:'en'})},'../lib/supabase':{supabase},
    '../utils/prayerPreferences':{readPrayerCountry:async()=>null},'../config/directoryCountries.json':require('../src/config/directoryCountries.json')};
  const directory=load('src/context/DirectoryCountry.js',mocks);
  const Finder=load('src/screens/MosqueFinderScreen.js',{...mocks,'../components/OfflineButton':{OfflineButton:'offline-button'},'../utils/offlineContent':{readDirectory:async()=>null},'../context/DirectoryCountry':directory}).default;
  const tree=()=>React.createElement(directory.DirectoryCountryProvider,null,React.createElement(Finder));
  const has=(app,n)=>app.root.findAllByType('text').some(t=>t.children.includes(n));
  const settle=()=>act(()=>new Promise(resolve=>setTimeout(resolve,20)));
  let app;await act(async()=>{app=create(tree());});
  assert.deepEqual(calls,[]);assert.deepEqual(facets,[]);
  assert.deepEqual(countries,[{token:'Bearer bd-account',client:'native',homeCountry:null,deviceCountry:'CA'}]);
  await act(async()=>resolveCountry('BD'));await settle();
  assert.deepEqual(calls.map(q=>q.country_filter),['BD']);assert.deepEqual(facets,['BD']);
  assert.ok(has(app,'directory.empty Bangladesh'));assert.ok(!has(app,'Canadian mosque'));
  await act(async()=>listener('SIGNED_IN',session('canadian-account')));
  assert.ok(!has(app,'directory.empty Bangladesh'));
  await act(async()=>resolveCountry('CA'));await settle();
  assert.equal(calls.at(-1).country_filter,'CA');assert.equal(facets.at(-1),'CA');assert.ok(has(app,'Canadian mosque'));
  await act(async()=>listener('SIGNED_OUT',null));
  assert.ok(!has(app,'Canadian mosque'));
  await act(async()=>resolveCountry(null));await settle();
  assert.ok(has(app,'directory.choose'));assert.equal(calls.length,2);assert.equal(facets.length,2);
  await act(async()=>app.unmount());
});

test('mosques default to the setup country for manual and GPS locations', async t => {
  const oldFetch = global.fetch;
  t.after(() => { global.fetch = oldFetch; });
  const values = new Map([
    ['@mosque_directory_guest_country_v1', 'US'],
    ['@directory.verified.v1.guest', 'US'],
  ]);
  const storage = {
    getItem: async key => values.get(key) ?? null,
    setItem: async (key, value) => values.set(key, value),
    removeItem: async key => values.delete(key),
    multiRemove: async keys => keys.forEach(key => values.delete(key)),
  };
  const geocodes = [];
  let address = { city: 'Dhaka', isoCountryCode: 'BD' };
  const preferenceMocks = {
    '@react-native-async-storage/async-storage': storage,
    'expo-location': {
      getForegroundPermissionsAsync: async () => ({ status: 'granted' }),
      reverseGeocodeAsync: async coords => { geocodes.push(coords); return [address]; },
    },
    './locationCache': {
      getCachedLocation: async () => ({ latitude: 23.8041, longitude: 90.4152 }),
      withLocationTimeout: promise => promise,
    },
  };
  const preferences = load('src/utils/prayerPreferences.js', preferenceMocks);
  const { DirectoryCountryProvider, useDirectoryCountry } = load('src/context/DirectoryCountry.js', {
    ...preferenceMocks,
    react: React,
    'react-native': {
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
      FlatList: 'flat', TouchableOpacity: 'touch', View: 'view', ActivityIndicator: 'spinner',
    },
    '@react-navigation/native': { useIsFocused: () => true },
    'expo-localization': { getLocales: () => [{ regionCode: 'US' }] },
    '../components/LocalizedPrimitives': { LocalizedText: 'text', LocalizedTextInput: 'input', LocalizedSafeAreaView: 'safe' },
    '../hooks/useTheme': { useTheme: () => ({ colors: {} }) },
    './LocaleContext': { useAppLocale: () => ({ locale: 'en' }) },
    '../lib/supabase': { supabase: { auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: async () => ({ data: { session: null } }),
    } } },
    '../utils/prayerPreferences': preferences,
    '../i18n': { tr: key => key },
  });
  const requestBodies = [];
  let offline = false;
  global.fetch = async (_, options) => {
    const body = JSON.parse(options.body);
    requestBodies.push(body);
    if (offline) throw Error('Offline');
    return { ok: true, json: async () => ({ country: { Bangladesh: 'BD', BD: 'BD', Canada: 'CA' }[body.homeCountry] }) };
  };

  function Consumer() {
    return React.createElement('scope', { country: useDirectoryCountry() });
  }

  async function expectScope(country, preference) {
    let tree;
    await act(async () => { tree = create(React.createElement(DirectoryCountryProvider, null, React.createElement(Consumer))); });
    try {
      assert.deepEqual(requestBodies.at(-1), { client: 'native', homeCountry: preference, deviceCountry: 'US' });
      if (country) {
        assert.equal(tree.root.findByType('scope').props.country, country);
      } else {
        assert.equal(tree.root.findAllByType('scope').length, 0);
        assert.ok(tree.root.findAllByType('text').some(node => node.children.includes('directory.loadFailed')));
      }
    } finally {
      await act(async () => tree.unmount());
    }
  }

  await preferences.savePlace({ mode: 'city', city: 'Dhaka', country: 'Bangladesh' });
  await expectScope('BD', 'Bangladesh');
  assert.equal(geocodes.length, 0);

  const gpsPlace = await preferences.locatePrayerPlace();
  assert.equal(gpsPlace.countryCode, 'BD');
  await preferences.savePlace(gpsPlace);
  await expectScope('BD', 'BD');
  assert.deepEqual(geocodes, [{ latitude: 23.8, longitude: 90.42 }]);

  address = { city: 'Toronto', isoCountryCode: 'CA' };
  await preferences.savePlace({ ...gpsPlace, updated: 0 });
  await preferences.currentPrayerPlace();
  assert.equal(await preferences.readPrayerCountry(), 'BD');

  address = { city: 'Dhaka', isoCountryCode: 'BD' };
  await preferences.savePlace({ mode: 'gps', latitude: 23.8, longitude: 90.42 });
  await expectScope('BD', 'BD');
  assert.equal(geocodes.length, 3);

  offline = true;
  await expectScope('BD', 'BD');
  await preferences.savePlace({ mode: 'city', city: 'Toronto', country: 'Canada' });
  await expectScope(null, 'Canada');
});
