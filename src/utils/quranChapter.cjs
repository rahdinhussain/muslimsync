const { getTranslationEndpoints, hostedChapter } = require('../i18n/quran-sources.cjs');

function validate(rows, count) {
  return Array.isArray(rows) && rows.length === count && rows.every((v, i) =>
    v?.number === i + 1 && typeof v.text === 'string' && v.text.trim());
}
async function fetchChapter(surah, edition = null, signal, request = fetch) {
  const n = surah.number;
  const expectedEdition = edition || 'quran-uthmani';
  const endpoints = edition ? getTranslationEndpoints(edition, n) : [hostedChapter(expectedEdition, n)];
  for (const {format, url, upstreamEdition} of endpoints) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) throw Error('Cancelled');
    signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, 12000);
    try {
      const response = await request(url, {signal: controller.signal, headers: {Accept: 'application/json'}});
      if (!response.ok) continue;
      const data = await response.json();
      if (format === 'hosted') {
        if (!controller.signal.aborted && data.chapter === n && data.edition === expectedEdition && validate(data.verses, surah.ayahs)) {
          return data.verses;
        }
        continue;
      }
      let list;
      if (format === 'alquran') {
        if (data.data?.number !== n || data.data?.edition?.identifier !== (upstreamEdition || edition)) continue;
        list = data.data.ayahs;
      } else if (format === 'github') list = data.chapter || data;
      else list = edition ? data.translations : data.verses;
      if (!Array.isArray(list) || list.length !== surah.ayahs) continue;
      if (list.some(row => (row.verse_key && Number(row.verse_key.split(':')[0]) !== n) || (row.chapter && Number(row.chapter) !== n))) continue;
      const verses = list.map((row, i) => ({
        number: Number(row.numberInSurah || row.verse_key?.split(':')[1] || row.verse_number || row.verse || i + 1),
        text: String(row.text_uthmani || row.text || '').trim()
      }));
      if (!controller.signal.aborted && validate(verses, surah.ayahs)) return verses;
    } catch { /* Try the next provider for the same text and edition. */ }
    finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  }
  throw Error('Chapter unavailable');
}
module.exports = { validate, fetchChapter };
