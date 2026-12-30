import { expect, it } from 'vitest';
import { VoiceFollower, numberWords, spoken } from '../src/modules/prompter/voice.js';
import { deepgramLanguage } from '../src/modules/prompter/wordListener.js';
import { textToDoc, tokenize } from '../src/modules/scripts/text.js';
const words = (t) => tokenize(textToDoc(t)).words;

it('says numbers the way people read them', () => {
  expect(numberWords(12)).toEqual(['twelve']);
  expect(numberWords(2026)).toEqual(['two', 'thousand', 'twenty', 'six']);
  expect(spoken(['opens', 'on', '15', 'june'])).toEqual(['opens', 'on', 'fifteen', 'june']);
});

it('follows when the speech engine writes digits but the script spells the number', () => {
  const f = new VoiceFollower(words('Our new school opens with twelve classrooms and a big library for the village'));
  f.feed('our new school opens with 12 classrooms and', 1);
  expect(f.heard).toBeGreaterThanOrEqual(7);
  f.feed('opens with 12 classrooms and a big library', 2);
  expect(f.heard).toBeGreaterThanOrEqual(10);
});

it('follows when the script has digits and the engine says them in words', () => {
  const f = new VoiceFollower(words('We planted 1,500 trees across 25 villages this year'));
  f.feed('we planted one thousand five hundred trees across twenty five villages', 1);
  expect(f.heard).toBeGreaterThanOrEqual(6);
});

it('sends each language to Deepgram only where Deepgram hears it', () => {
  expect(deepgramLanguage('ta-IN')).toBe('ta');
  expect(deepgramLanguage('pa-Guru-IN')).toBe('pa');
  expect(deepgramLanguage('en-IN')).toBe('en-IN');
  expect(deepgramLanguage('ne-NP')).toBe('hi');
  expect(deepgramLanguage('sat-IN')).toBe(null);
});
