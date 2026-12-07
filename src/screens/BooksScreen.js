import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Alert, AppState, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {Ionicons} from '@expo/vector-icons';
import {LocalizedSafeAreaView as SafeAreaView, LocalizedText as Text, LocalizedTextInput as TextInput} from '../components/LocalizedPrimitives';
import {useTheme} from '../hooks/useTheme';
import {useAppLocale} from '../context/LocaleContext';
import {tr, formatNumber} from '../i18n';
import {cachedCatalog, refreshCatalog, savedBooks, saveBook, removeBook} from '../utils/bookStorage';

export default function BooksScreen({navigation}) {
  const {colors} = useTheme();
  const {isRTL} = useAppLocale();
  const focused = useIsFocused();
  const [catalog, setCatalog] = useState({books: [], categories: []});
  const [saved, setSaved] = useState({});
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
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

  const sections = useMemo(() => {
    const all = new Map([...catalog.books, ...Object.values(saved)].map(book => [book.id, book]));
    const categories = new Map(catalog.categories.map(category => [category.id, {...category, data: []}]));
    const other = {id: 'uncategorized', data: []};
    const needle = search.trim().toLocaleLowerCase();
    for (const book of all.values()) {
      if (filter === 'saved' && !saved[book.id]) continue;
      if (filter !== 'all' && filter !== 'saved' && book.category_id !== filter) continue;
      if (!(book.title + ' ' + book.author).toLocaleLowerCase().includes(needle)) continue;
      (categories.get(book.category_id) || other).data.push(book);
    }
    return [...categories.values(), other].filter(section => section.data.length > 0);
  }, [catalog, saved, filter, search]);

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

  const categories = [
    {id: 'all', name: tr('library.all')},
    {id: 'saved', name: tr('library.saved')},
    ...catalog.categories,
  ];
  const background = {backgroundColor: colors.surface};
  const ink = {color: colors.text};
  const muted = {color: colors.textSecondary};
  return (
    <SafeAreaView edges={['top']} style={[styles.screen, background]}>
      <View style={styles.controls}>
        <View style={styles.row}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('library.back')}
            style={[styles.iconButton, {backgroundColor: colors.cardSecondary}]} onPress={() => navigation.goBack()}>
            <Ionicons name={isRTL ? 'chevron-forward' : 'chevron-back'} size={23} color={colors.text} />
          </Pressable>
          <Text accessibilityRole="header" style={[styles.title, ink]}>{tr('library.books')}</Text>
        </View>
        <View style={[styles.search, {backgroundColor: colors.cardSecondary}]}>
          <Ionicons name="search-outline" size={19} color={colors.textSecondary} />
          <TextInput accessibilityLabel={tr('library.search')} placeholder={tr('library.search')} placeholderTextColor={colors.textSecondary}
            value={search} onChangeText={setSearch} style={[styles.searchInput, ink]} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {categories.map(category => (
            <Pressable key={category.id} accessibilityRole="button" accessibilityState={{selected: filter === category.id}}
              onPress={() => setFilter(category.id)} style={[styles.filter, {backgroundColor: filter === category.id ? colors.text : colors.cardSecondary}]}>
              <Text style={{color: filter === category.id ? colors.background : colors.text, fontWeight: '600'}}>{category.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {error && <Pressable accessibilityRole="button" onPress={refresh}><Text style={muted}>{tr('library.offline')} · {tr('library.refresh')}</Text></Pressable>}
      </View>
      <SectionList sections={sections} keyExtractor={book => book.id} stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list} extraData={progress}
        refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} tintColor={colors.text} />}
        ListEmptyComponent={busy ? <ActivityIndicator color={colors.text} /> : <Text style={ink}>{tr('library.empty')}</Text>}
        renderSectionHeader={({section}) => section.name && filter !== section.id
          ? <Text accessibilityRole="header" style={[styles.category, muted]}>{section.name}</Text>
          : null}
        renderItem={({item: book}) => {
          const read = () => navigation.navigate('BookReader', {book});
          const isSaved = Boolean(saved[book.id]);
          const downloading = progress[book.id] != null;
          const saveLabel = downloading ? formatNumber(progress[book.id], {style: 'percent'})
            : tr(isSaved ? 'library.remove' : 'library.download');
          return (
            <View style={[styles.card, {borderColor: colors.borderVisible, backgroundColor: colors.cardSecondary}]}>
              <View style={styles.row}>
                <View style={[styles.bookIcon, background]}>
                  <Ionicons name={isSaved ? 'bookmark-outline' : 'book-outline'} size={22} color={colors.text} />
                </View>
                <View style={styles.details}>
                  <Text style={[styles.bookTitle, ink]}>{book.title}</Text>
                  {!!book.author && <Text style={muted}>{book.author}</Text>}
                </View>
              </View>
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={read} style={[styles.action, {backgroundColor: colors.text}]}>
                  <Ionicons name="book-outline" size={17} color={colors.background} />
                  <Text style={{color: colors.background, fontWeight: '600'}}>{tr('library.read')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={downloading} onPress={() => isSaved ? remove(book) : download(book)}
                  style={[styles.action, background]}>
                  <Ionicons name={isSaved ? 'checkmark-circle-outline' : 'download-outline'} size={18} color={colors.text} />
                  <Text style={ink}>{saveLabel}</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1},
  controls: {paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12, gap: 12},
  row: {flexDirection: 'row', alignItems: 'center', gap: 12},
  title: {fontSize: 30, fontWeight: '800', flex: 1},
  iconButton: {width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center'},
  search: {borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12},
  searchInput: {flex: 1, minHeight: 46, paddingVertical: 9, paddingHorizontal: 2},
  filters: {gap: 8},
  filter: {minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 22},
  list: {paddingHorizontal: 18, paddingBottom: 26},
  category: {fontSize: 15, fontWeight: '700', marginTop: 12, marginBottom: 8},
  card: {borderRadius: 18, borderWidth: 1, padding: 14, gap: 13, marginBottom: 10},
  bookIcon: {width: 43, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center'},
  details: {flex: 1, gap: 4},
  bookTitle: {fontSize: 17, fontWeight: '700'},
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  action: {flexDirection: 'row', minHeight: 44, alignItems: 'center', gap: 7, paddingHorizontal: 13, borderRadius: 12},
});
