import { expect, it } from 'vitest';
import { WORDS } from '../src/i18n/words.js';
import { matchCommand } from '../src/modules/prompter/voice.js';

it('has Tamil and Hindi for every entry', () => {
  for (const [en, [ta, hi]] of Object.entries(WORDS)) {
    expect(ta, en).toBeTruthy();
    expect(hi, en).toBeTruthy();
  }
});
it('hears commands in Tamil and Hindi', () => {
  expect(matchCommand('சரி பதிவைத் தொடங்கு')).toBe('start-recording');
  expect(matchCommand('ரெக்கார்டிங்கை நிறுத்துங்க')).toBe('stop-recording');
  expect(matchCommand('अब रिकॉर्डिंग बंद करो')).toBe('stop-recording');
  expect(matchCommand('थोड़ा धीरे करो')).toBe('slow-down');
  expect(matchCommand('मेहनत जारी रखो', 'हमें मेहनत जारी रखो')).toBe(null);
  expect(matchCommand('stop recording')).toBe('stop-recording');
});

import { MORE } from '../src/i18n/more.js';
import { APP_LANGUAGES, VOICE_FOR, translateFor } from '../src/i18n/translate.js';
import { hearAs, listenLanguage, soundOnly } from '../src/modules/prompter/voice.js';

it('offers English and all 22 scheduled languages', () => {
  expect(APP_LANGUAGES).toHaveLength(23);
  expect(VOICE_FOR.pa).toBe('pa-Guru-IN');
  expect(VOICE_FOR.te).toBe('te-IN');
});
it('translates only text that exists in English', () => {
  for (const [lang, map] of Object.entries(MORE)) {
    for (const [en, out] of Object.entries(map)) {
      expect(out, `${lang}: ${en}`).toBeTruthy();
      expect(out).not.toBe(en);
    }
  }
});
it('falls back to a related language, then English', () => {
  expect(translateFor('Settings', 'te')).toBe('సెట్టింగ్‌లు');
  expect(translateFor('Settings', 'doi')).toBe('सेटिंग्स'); // Dogri reads Hindi's line
  expect(translateFor('Settings', 'sat')).toBe('Settings');
  expect(translateFor('Settings', 'ta')).toBe('அமைப்புகள்');
});
it('listens in the language the letters belong to', () => {
  const w = (s) => s.split(' ').map((text) => ({ text }));
  expect(listenLanguage(w('ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਜੀ'), 'en-IN')).toBe('pa-Guru-IN');
  expect(listenLanguage(w('ନମସ୍କାର ସମସ୍ତଙ୍କୁ'), 'en-IN')).toBe('or-IN');
  expect(listenLanguage(w('سب کو سلام'), 'en-IN')).toBe('ur-IN');
  expect(listenLanguage(w('नमस्कार सभ गोटे'), 'mai-IN')).toBe('mai-IN');
  expect(hearAs('mai-IN')).toBe('hi-IN');
  expect(hearAs('kok-IN')).toBe('mr-IN');
  expect(hearAs('te-IN')).toBe('te-IN');
  expect(soundOnly('sat-IN')).toBe(true);
  expect(soundOnly('bn-IN')).toBe(false);
});
