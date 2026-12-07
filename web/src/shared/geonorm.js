// B5: one normaliser for every geography search (customer app, dashboards, server).
// Ignores spaces/punctuation, diacritics & tatweel, hamza forms, taa marbuta and alif maqsura,
// so «كفربطنا» = «كفر بطنا», «دير خبية» = «ديرخبية», «اشرفية» = «أشرفية».
export const geoNorm = s => String(s || '').toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '')
  .replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[^\p{L}\p{N}]+/gu, '')
