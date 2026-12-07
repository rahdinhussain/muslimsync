const test = require('node:test');
const assert = require('node:assert/strict');
const babel = require('@babel/core');
const React = require('react');
const {act, create} = require('react-test-renderer');
const languages = require('../i18n/languages.json').languages;

global.IS_REACT_ACT_ENVIRONMENT = true;

function mountShelf(storage, isRTL = false) {
  const language = code => languages.find(record => record.code === code);
  const reader = [];
  let onBack;
  const navigation = {
    addListener(name, handler) {
      assert.equal(name, 'beforeRemove');
      onBack = handler;
      return () => { onBack = null; };
    },
    goBack() { reader.push('back'); },
    navigate(route, {book}) { reader.push([route, book.id]); },
  };
  function FlatList({ListHeaderComponent, ListEmptyComponent, data, renderItem, testID, onRefresh}) {
    return React.createElement('list', {testID, onRefresh}, ListHeaderComponent,
      data.length ? data.map(item => React.createElement(React.Fragment, {key: item.id}, renderItem({item}))) : ListEmptyComponent);
  }
  const controls = {
    'react-native': {
      ActivityIndicator: 'activity', AppState: {addEventListener: () => ({remove() {}})},
      FlatList, Pressable: 'press', ScrollView: 'scroll', StyleSheet: {create: styles => styles},
      View: 'view', useWindowDimensions: () => ({width: 390, fontScale: 1}), Alert: {alert() {}},
    },
    '@react-navigation/native': {useIsFocused: () => true},
    '@expo/vector-icons': {Ionicons: 'icon'},
    '../components/LocalizedPrimitives': {LocalizedSafeAreaView: 'safe', LocalizedText: 'text', LocalizedTextInput: 'input'},
    '../components/ScreenIntro': {ScreenIntro: ({leading}) => leading, ScreenIntroAction: 'intro-action'},
    '../hooks/useTheme': {useTheme: () => ({colors: {}})},
    '../context/LocaleContext': {useAppLocale: () => ({locale: isRTL ? 'ar' : 'en', isRTL})},
    '../i18n': {LANGUAGES: languages, getLanguage: language, intlLocale: locale => locale, normalizeLocale: code => language(code.split('-')[0])?.code,
      tr: key => key, formatNumber: String},
    '../utils/bookStorage': storage,
  };
  const file = require.resolve('../src/screens/BooksScreen.js');
  const {code} = babel.transformFileSync(file, {configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-modules-commonjs', '@babel/plugin-transform-react-jsx']});
  const mod = {exports: {}};
  new Function('module', 'exports', 'require', code)(mod, mod.exports, id => controls[id] ?? require(id));
  return {
    render: async () => {
      let app;
      await act(async () => { app = create(React.createElement(mod.exports.default, {navigation})); });
      return app;
    },
    nativeBack: async () => {
      let blocked = false;
      await act(async () => onBack({data: {action: {type: 'GO_BACK'}}, preventDefault: () => { blocked = true; }}));
      return blocked;
    },
    reader,
  };
}

function node(app, type, id) {
  return app.root.findAllByType(type).find(item => item.props.testID === id);
}
async function press(app, id) {
  await act(async () => node(app, 'press', id).props.onPress());
}

test('books browse by topic, filter by edition language before opening a category, and keep reader access', async t => {
  const categories = [{id: 'hadith', name: 'Hadith collections'}, {id: 'history', name: 'Islamic history'}];
  const books = [
    {id: 'sahih', title: 'Sahih al-Bukhari', category_id: 'hadith', language: 'ar'},
    {id: 'english', title: 'A history', category_id: 'history', language: 'English'},
    {id: 'english-gb', title: 'History of a city', category_id: 'history', language: 'en-GB'},
    {id: 'arabic', title: 'History of a city in Arabic', category_id: 'history', language: 'Arabic'},
  ];
  const shelf = mountShelf({
    savedBooks: async () => ({}),
    cachedCatalog: async () => ({categories: [], books: []}),
    refreshCatalog: async () => ({categories, books}),
  });
  const app = await shelf.render();
  t.after(() => act(async () => app.unmount()));

  assert.ok(node(app, 'list', 'books-categories'));
  assert.equal(node(app, 'view', 'book-sahih'), undefined);
  assert.ok(node(app, 'press', 'books-category-hadith'));
  assert.ok(node(app, 'press', 'books-category-history'));

  await press(app, 'books-language');
  assert.ok(node(app, 'press', 'books-language-ar'));
  assert.ok(node(app, 'press', 'books-language-en'));
  assert.equal(node(app, 'press', 'books-language-en-gb'), undefined);
  assert.equal(node(app, 'press', 'books-language-bn'), undefined);
  await press(app, 'books-language-en');
  assert.equal(node(app, 'press', 'books-category-hadith'), undefined);
  await press(app, 'books-category-history');
  assert.ok(node(app, 'view', 'book-english'));
  assert.ok(node(app, 'view', 'book-english-gb'));
  assert.equal(node(app, 'view', 'book-arabic'), undefined);
  const read = node(app, 'view', 'book-english').findAllByType('press')[0];
  await act(async () => read.props.onPress());
  assert.deepEqual(shelf.reader, [['BookReader', 'english']]);
  assert.equal(await shelf.nativeBack(), true);
  assert.ok(node(app, 'list', 'books-categories'));
  assert.equal(node(app, 'press', 'books-category-hadith'), undefined);

  books.push({id: 'bangla', title: 'ইসলামের ইতিহাস', category_id: 'history', language: 'bn'});
  await act(async () => node(app, 'list', 'books-categories').props.onRefresh());
  await press(app, 'books-language');
  assert.ok(node(app, 'press', 'books-language-bn'));
  assert.equal(await shelf.nativeBack(), true);
  assert.equal(node(app, 'press', 'books-language-bn'), undefined);
});

test('the dropdown still includes a saved Bangla edition while the catalog is offline', async t => {
  const book = {id: 'local', title: 'কোরআন শরীফ', category_id: 'quran', language: 'bn'};
  const shelf = mountShelf({
    savedBooks: async () => ({local: book}),
    cachedCatalog: async () => ({categories: [], books: []}),
    refreshCatalog: async () => { throw Error('offline'); },
  }, true);
  const app = await shelf.render();
  t.after(() => act(async () => app.unmount()));
  await press(app, 'books-language');
  await press(app, 'books-language-bn');
  await press(app, 'books-downloaded');
  assert.ok(node(app, 'view', 'book-local'));
  assert.equal(app.root.findByType('intro-action').props.icon, 'chevron-forward');
});
