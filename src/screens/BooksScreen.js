import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Alert, AppState, FlatList, Pressable, ScrollView, StyleSheet, View, useWindowDimensions} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {Ionicons} from '@expo/vector-icons';
import {LocalizedSafeAreaView as SafeAreaView, LocalizedText as Text, LocalizedTextInput as TextInput} from '../components/LocalizedPrimitives';
import {ScreenIntro, ScreenIntroAction} from '../components/ScreenIntro';
import {useTheme} from '../hooks/useTheme';
import {useAppLocale} from '../context/LocaleContext';
import {LANGUAGES, getLanguage, intlLocale, normalizeLocale, tr, formatNumber} from '../i18n';
import {cachedCatalog, refreshCatalog, savedBooks, saveBook, removeBook} from '../utils/bookStorage';

const categoryIcons = new Map(Object.entries({
  'Quran': 'book-outline',
  'Quran translations': 'language-outline',
  'Tafsir': 'reader-outline',
  'Hadith collections': 'albums-outline',
  'Hadith studies': 'school-outline',
  'Seerah and biography': 'person-outline',
  'Islamic creed': 'star-outline',
  'Islamic history': 'time-outline',
  'Islamic spirituality': 'heart-outline',
  'Fiqh and worship': 'compass-outline',
  'Faith and practice': 'leaf-outline',
}));

function searchKey(value) {
  return String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase();
}

const languageAliases = new Map(LANGUAGES.flatMap(language =>
  [language.code, language.name, language.nativeName, language.intlLocale]
    .map(label => [searchKey(label), language.code]),
));

function editionLanguage(locale) {
  const label = String(locale ?? '').trim();
  const code = label.toLowerCase().replace(/_/g, '-');
  return languageAliases.get(searchKey(label)) || normalizeLocale(code) ||
    (/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(code) ? code.split('-')[0] : code);
}

function languageLabel(code, raw, locale) {
  if (!code) return tr('status.unknown', {ns: 'common'});
  const registered = getLanguage(code);
  if (/^[a-z]{2,3}$/.test(code)) {
    // Use the UI language when available, but keep labels usable on older runtimes.
    try {
      const label = new Intl.DisplayNames([intlLocale(locale)], {type: 'language', fallback: 'none'})
        .of(registered?.intlLocale || code);
      if (label) return label;
    } catch { /* The bundled names below work without Intl.DisplayNames. */ }
  }
  return registered?.name || raw || code;
}

function matchesBook(book, query) {
  return !query || searchKey(book.title + ' ' + book.author).includes(query);
}

export default function BooksScreen({navigation}) {
  const {colors} = useTheme();
  const {isRTL, locale} = useAppLocale();
  const {width, fontScale} = useWindowDimensions();
  const focused = useIsFocused();
  const [catalog, setCatalog] = useState({books: [], categories: []});
  const [saved, setSaved] = useState({});
  const [categoryId, setCategoryId] = useState(null);
  const [showDownloaded, setShowDownloaded] = useState(false);
  const [language, setLanguage] = useState(null);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const [progress, setProgress] = useState({});
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    if (!focused) return;
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => listener.remove();
  }, [focused, refresh]);

  useEffect(() => {
    if (!focused) return;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    setBusy(true);
    setError(false);
    (async () => {
      const [disk, cache] = await Promise.all([savedBooks(), cachedCatalog()]);
      if (!live) return;
      setSaved(disk);
      setCatalog(cache);
      const fresh = await refreshCatalog(controller.signal);
      if (live) setCatalog(fresh);
    })().catch(() => {
      if (live) setError(true);
    }).finally(() => {
      clearTimeout(timer);
      if (live) setBusy(false);
    });
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [focused, revision]);

  const showBooks = categoryId !== null || showDownloaded;
  const backWithinShelf = useCallback(() => {
    if (languageOpen) {
      setLanguageOpen(false);
      return true;
    }
    if (showBooks) {
      setCategoryId(null);
      setShowDownloaded(false);
      return true;
    }
    return false;
  }, [showBooks, languageOpen]);

  useEffect(() => {
    if (!focused || (!showBooks && !languageOpen)) return;
    return navigation.addListener('beforeRemove', event => {
      if (['GO_BACK', 'POP'].includes(event.data.action.type) && backWithinShelf()) {
        event.preventDefault();
      }
    });
  }, [focused, showBooks, languageOpen, navigation, backWithinShelf]);

  const catalogBooks = useMemo(() => {
    const booksById = new Map(catalog.books.map(book => [book.id, book]));
    for (const book of Object.values(saved)) {
      if (!booksById.has(book.id)) booksById.set(book.id, book);
    }
    return [...booksById.values()].map(book => ({book, language: editionLanguage(book.language)}));
  }, [catalog.books, saved]);

  const languageChoices = useMemo(() => {
    const languages = new Map();
    for (const entry of catalogBooks) {
      if (!languages.has(entry.language)) {
        languages.set(entry.language, languageLabel(entry.language, entry.book.language, locale));
      }
    }
    return [...languages].sort(([, a], [, b]) => a.localeCompare(b, intlLocale(locale)));
  }, [catalogBooks, locale]);

  // A refresh can remove the last edition of a particular language.
  const selectedLanguage = languageChoices.some(([code]) => code === language) ? language : null;
  const query = searchKey(search);
  const {categories, downloaded, categoryBooks} = useMemo(() => {
    const folders = new Map(catalog.categories.map(category => [category.id, {...category, books: []}]));
    const uncategorized = {id: 'uncategorized', name: tr('library.books'), books: []};
    const offline = [];
    for (const {book, language: bookLanguage} of catalogBooks) {
      if (selectedLanguage !== null && bookLanguage !== selectedLanguage) continue;
      if (!matchesBook(book, query)) continue;
      (folders.get(book.category_id) || uncategorized).books.push(book);
      if (saved[book.id]) offline.push(book);
    }
    folders.set(uncategorized.id, uncategorized);
    return {
      categories: [...folders.values()].filter(category => category.books.length),
      downloaded: offline,
      categoryBooks: folders.get(categoryId)?.books || [],
    };
  }, [catalog.categories, catalogBooks, categoryId, locale, query, saved, selectedLanguage]);

  async function download(book) {
    setProgress(prev => ({...prev, [book.id]: 0}));
    try {
      const entry = await saveBook(book, fraction => setProgress(prev => ({...prev, [book.id]: fraction})));
      setSaved(prev => ({...prev, [book.id]: entry}));
    } catch {
      Alert.alert(tr('library.error'));
    } finally {
      setProgress(prev => {
        const next = {...prev};
        delete next[book.id];
        return next;
      });
    }
  }

  function remove(book) {
    Alert.alert(tr('library.remove'), book.title, [
      {text: tr('actions.cancel', {ns: 'common'}), style: 'cancel'},
      {text: tr('library.remove'), style: 'destructive', onPress: async () => {
        try {
          await removeBook(book.id);
          setSaved(await savedBooks());
        } catch {
          Alert.alert(tr('library.error'));
        }
      }},
    ]);
  }

  const columns = width >= 360 && fontScale <= 1.3 ? 2 : 1;
  const background = {backgroundColor: colors.surface};
  const border = {borderColor: colors.borderVisible};
  const panel = {backgroundColor: colors.card};
  const accentTile = {backgroundColor: colors.accentSoft};
  const ink = {color: colors.text};
  const muted = {color: colors.textSecondary};
  const accent = {color: colors.accent};
  const chevron = isRTL ? 'chevron-back' : 'chevron-forward';
  const title = showDownloaded ? tr('library.saved')
    : catalog.categories.find(category => category.id === categoryId)?.name || tr('library.books');
  const empty = busy ? <ActivityIndicator color={colors.accent} /> : <Text style={[styles.empty, muted]}>{tr('library.empty')}</Text>;
  const allLanguages = tr('library.allLanguages');
  const choices = [[null, allLanguages], ...languageChoices];
  const selectedLabel = choices.find(([code]) => code === selectedLanguage)?.[1];

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, background]}>
      <View style={styles.container}>
        <View style={styles.intro}>
          <ScreenIntro title={title} leading={
            <ScreenIntroAction icon={isRTL ? 'chevron-forward' : 'chevron-back'} label={tr('library.back')}
              onPress={() => { if (!backWithinShelf()) navigation.goBack(); }} />
          } />
        </View>
        <View style={styles.controls}>
          <View style={[styles.language, panel, border]}>
            <Pressable testID="books-language" accessibilityRole="button"
              accessibilityLabel={tr('language.title', {ns: 'common'})}
              accessibilityValue={{text: selectedLabel}}
              accessibilityState={{expanded: languageOpen}}
              onPress={() => setLanguageOpen(open => !open)} style={[styles.row, styles.languageButton]}>
              <View style={[styles.smallTile, accentTile]}><Ionicons name="language-outline" size={18} color={colors.accent} /></View>
              <View style={styles.details}>
                <Text style={[styles.label, muted]}>{tr('language.title', {ns: 'common'})}</Text>
                <Text style={[styles.selection, ink]}>{selectedLabel}</Text>
              </View>
              <Ionicons name={languageOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
            </Pressable>
            {languageOpen && (
              <ScrollView keyboardShouldPersistTaps="handled" style={[styles.dropdown, border]}>
                {choices.map(([code, label]) => (
                  <Pressable key={code === null ? 'all-languages' : 'language-' + code} testID={`books-language-${code ?? 'all'}`} accessibilityRole="radio"
                    accessibilityState={{checked: code === selectedLanguage}}
                    onPress={() => { setLanguage(code); setLanguageOpen(false); }}
                    style={[styles.row, styles.option, code === selectedLanguage && accentTile]}>
                    <Text style={[styles.details, code === selectedLanguage ? accent : ink]}>{label}</Text>
                    {code === selectedLanguage && <Ionicons name="checkmark" size={18} color={colors.accent} />}
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>
          <View style={[styles.search, panel, border]}>
            <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
            <TextInput accessibilityLabel={tr('library.search')} placeholder={tr('library.search')}
              placeholderTextColor={colors.textSecondary} value={search} onChangeText={setSearch} style={[styles.searchInput, ink]} />
            {!!search && <Pressable accessibilityRole="button" accessibilityLabel={tr('actions.clear', {ns: 'common'})}
              onPress={() => setSearch('')} style={styles.iconButton}>
              <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
            </Pressable>}
          </View>
          {error && <Pressable accessibilityRole="button" onPress={refresh} style={[styles.row, styles.retry]}>
            <Ionicons name="refresh" size={18} color={colors.accent} />
            <Text style={[styles.details, muted]}>{tr('library.offline')} · {tr('library.refresh')}</Text>
          </Pressable>}
        </View>
        {showBooks ? (
          <FlatList key="books" testID="books-results" data={showDownloaded ? downloaded : categoryBooks} extraData={progress}
            keyExtractor={book => book.id} contentContainerStyle={styles.list}
            refreshing={busy} onRefresh={refresh} keyboardShouldPersistTaps="handled"
            ListEmptyComponent={empty}
            renderItem={({item: book}) => {
              const isSaved = Boolean(saved[book.id]);
              const downloading = progress[book.id] != null;
              const saveLabel = downloading ? formatNumber(progress[book.id], {style: 'percent'})
                : tr(isSaved ? 'library.remove' : 'library.download');
              return (
                <View testID={`book-${book.id}`} style={[styles.bookCard, panel, border]}>
                  <View style={styles.row}>
                    <View style={[styles.bookTile, accentTile]}>
                      <Ionicons name={isSaved ? 'bookmark-outline' : 'book-outline'} size={21} color={colors.accent} />
                    </View>
                    <View style={styles.details}>
                      <Text accessibilityRole="header" style={[styles.bookTitle, ink]}>{book.title}</Text>
                      {!!book.author && <Text style={muted}>{book.author}</Text>}
                      <Text style={[styles.label, accent]}>{languageLabel(editionLanguage(book.language), book.language, locale)}</Text>
                    </View>
                  </View>
                  <View style={styles.actions}>
                    <Pressable accessibilityRole="button" accessibilityLabel={tr('library.read')}
                      onPress={() => navigation.navigate('BookReader', {book})}
                      style={[styles.action, {backgroundColor: colors.accent}]}>
                      <Ionicons name="book-outline" size={17} color={colors.onAccent} />
                      <Text style={[styles.actionLabel, {color: colors.onAccent}]}>{tr('library.read')}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={saveLabel} accessibilityState={{disabled: downloading}}
                      disabled={downloading} onPress={() => isSaved ? remove(book) : download(book)} style={[styles.action, accentTile]}>
                      <Ionicons name={isSaved ? 'checkmark-circle-outline' : 'download-outline'} size={18} color={colors.accent} />
                      <Text style={[styles.actionLabel, accent]}>{saveLabel}</Text>
                    </Pressable>
                  </View>
                </View>
              );
            }}
          />
        ) : (
          <FlatList key={`categories-${columns}`} testID="books-categories" data={categories} numColumns={columns}
            keyExtractor={category => category.id} columnWrapperStyle={columns > 1 ? styles.gridRow : undefined} contentContainerStyle={styles.list}
            refreshing={busy} onRefresh={refresh} keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <Pressable testID="books-downloaded" accessibilityRole="button" accessibilityLabel={tr('library.saved')} onPress={() => setShowDownloaded(true)}
                style={[styles.row, styles.downloads, panel, border]}>
                <View style={[styles.smallTile, accentTile]}>
                  <Ionicons name="bookmark-outline" size={19} color={colors.accent} />
                </View>
                <Text style={[styles.categoryTitle, styles.details, ink]}>{tr('library.saved')}</Text>
                <Text style={muted}>{formatNumber(downloaded.length)}</Text>
                <Ionicons name={chevron} size={16} color={colors.textSecondary} />
              </Pressable>
            }
            ListEmptyComponent={empty}
            renderItem={({item: category}) => (
              <Pressable testID={`books-category-${category.id}`} accessibilityRole="button" accessibilityLabel={category.name}
                onPress={() => { setCategoryId(category.id); setLanguageOpen(false); }}
                style={[styles.categoryCard, panel, border]}>
                <View style={[styles.row, styles.categoryTop]}>
                  <View style={[styles.smallTile, accentTile]}>
                    <Ionicons name={categoryIcons.get(category.name) || 'library-outline'} size={20} color={colors.accent} />
                  </View>
                  <Text style={[styles.categoryCount, muted]}>{formatNumber(category.books.length)}</Text>
                </View>
                <View style={[styles.row, styles.categoryBottom]}>
                  <Text style={[styles.details, styles.categoryTitle, ink]}>{category.name}</Text>
                  <Ionicons name={chevron} size={16} color={colors.textSecondary} />
                </View>
              </Pressable>
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1},
  container: {flex: 1, width: '100%', maxWidth: 656, alignSelf: 'center'},
  intro: {paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12},
  controls: {paddingHorizontal: 18, gap: 8, paddingBottom: 12},
  language: {borderWidth: 1, borderRadius: 16, overflow: 'hidden'},
  languageButton: {paddingHorizontal: 12, paddingVertical: 9},
  label: {fontSize: 12, fontWeight: '600'},
  selection: {fontSize: 16, fontWeight: '700'},
  dropdown: {maxHeight: 190, borderTopWidth: 1},
  option: {paddingHorizontal: 14, minHeight: 45, paddingVertical: 8},
  search: {borderWidth: 1, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 8, paddingStart: 12},
  searchInput: {flex: 1, minHeight: 46, paddingVertical: 9, paddingEnd: 12},
  retry: {minHeight: 44},
  list: {paddingHorizontal: 18, paddingBottom: 26},
  gridRow: {gap: 10},
  empty: {marginTop: 16},
  downloads: {borderWidth: 1, borderRadius: 15, minHeight: 56, padding: 10, marginBottom: 12},
  categoryCard: {flex: 1, minWidth: 0, minHeight: 111, justifyContent: 'space-between', borderRadius: 18, borderWidth: 1, padding: 12, gap: 12, marginBottom: 10},
  categoryTop: {justifyContent: 'space-between', alignItems: 'flex-start'},
  categoryBottom: {alignItems: 'flex-end'},
  categoryTitle: {fontSize: 15, fontWeight: '700'},
  categoryCount: {fontSize: 13, fontWeight: '600', paddingTop: 2},
  bookCard: {borderRadius: 18, borderWidth: 1, padding: 14, gap: 13, marginBottom: 10},
  row: {flexDirection: 'row', alignItems: 'center', gap: 10},
  iconButton: {minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center'},
  smallTile: {width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center'},
  bookTile: {width: 43, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center'},
  details: {flex: 1, minWidth: 0, gap: 3},
  bookTitle: {fontSize: 17, fontWeight: '700'},
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  action: {flexDirection: 'row', minHeight: 44, alignItems: 'center', gap: 7, paddingHorizontal: 13, paddingVertical: 6, borderRadius: 12},
  actionLabel: {flexShrink: 1, fontWeight: '700'},
});
