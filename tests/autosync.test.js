// AI Auto Sync: the text moves only for recognised words. These tests drive the real engine
// frame by frame (30 a second) and feed it transcripts the way the speech engines do.
import { describe, expect, it } from 'vitest';
import { PrompterEngine } from '../src/modules/prompter/engine.js';
import { VoiceFollower } from '../src/modules/prompter/voice.js';
import { textToDoc, tokenize } from '../src/modules/scripts/text.js';

const P1 = 'Good morning everyone and welcome to our annual celebration of young creators.';
const P2 = 'This year we received more than two thousand stories from schools across the state.';
const P3 = 'Every single one of them reminded us why honest storytelling still matters today.';
const P4 = 'Thank you for believing in this platform and for sharing your voice with the world.';

/**
 * Real conditions: you speak each word at its time; the speech engine returns it `delay` seconds
 * later (telling how long ago it was said, as Deepgram does); the microphone hears you while you talk.
 */
function setup(text, { delay = 0.5, mic = true } = {}) {
  const { words } = tokenize(textToDoc(text));
  const follower = new VoiceFollower(words, 130);
  const engine = new PrompterEngine({ total: words.length, mode: 'voice' });
  engine.follower = follower;
  engine.play(0);
  let t = 0;
  let heard = [];
  let saidAt = -Infinity;
  let said = 0;
  const pending = [];
  return {
    words,
    engine,
    follower,
    get said() {
      return said;
    },
    /** Runs the frame loop for `seconds`; `say` lists [secondsFromNow, word] spoken in that time. */
    run(seconds, say = [], each) {
      const end = t + seconds;
      const queue = say.map(([at, w]) => [t + at, w]);
      while (t < end - 1e-9) {
        t += 1 / 30;
        while (queue.length && queue[0][0] <= t) {
          const [at, w] = queue.shift();
          saidAt = at;
          said++;
          pending.push([at + delay, w]);
        }
        while (pending.length && pending[0][0] <= t) {
          heard.push(pending.shift()[1]);
          follower.feed(heard.slice(-12).join(' '), t, delay); // the engines send recent words with context
        }
        follower.talking = mic ? t - saidAt < 0.45 : null;
        engine.tick(1 / 30, t);
        each?.(t, engine.pos, said);
      }
      return engine.pos;
    },
    noise(text) {
      follower.feed(text, t);
    },
  };
}
const spoken = (text, from = 0, gap = 0.4) => text.split(' ').map((w, i) => [from + i * gap, w]);
const idx = (words, text) => words.findIndex((w) => w.text.replace(/\W/g, '') === text);

describe('AI Auto Sync follows actual speech only', () => {
  it('moves with the spoken words', () => {
    const s = setup([P1, P2].join('\n\n'));
    const pos = s.run(6, spoken(P1.split(' ').slice(0, 8).join(' ')));
    expect(pos).toBeGreaterThanOrEqual(7.5);
    expect(pos).toBeLessThanOrEqual(9);
  });

  it('silence: stops at the last recognised word and keeps the place', () => {
    const s = setup([P1, P2].join('\n\n'));
    s.run(4, spoken('Good morning everyone and welcome'));
    const held = s.run(1);
    const later = s.run(8); // eight seconds of nothing
    expect(held).toBeGreaterThanOrEqual(4.5);
    expect(later).toBeCloseTo(held, 1); // nothing moves during the silence
    expect(later).toBeLessThanOrEqual(6);
  });

  it('silent lip-syncing (lips move, no sound, no words): the text does not move', () => {
    const s = setup([P1, P2].join('\n\n'));
    expect(s.run(10)).toBe(0);
  });

  it('background noise and other voices that are not script words do not move it', () => {
    const s = setup([P1, P2].join('\n\n'));
    s.run(1);
    for (const junk of ['uh', 'hmm', 'mm hmm', 'okay yeah', 'ah', 'music playing loudly here']) {
      s.noise(junk);
      s.run(0.5);
    }
    expect(s.engine.pos).toBe(0);
  });

  it('a lone short word never moves the text', () => {
    const s = setup('It is a good day to be at the event of the year.');
    s.noise('a');
    s.run(1);
    s.noise('of');
    s.run(1);
    expect(s.engine.pos).toBe(0);
  });

  it('resumed speech carries on from the held place', () => {
    const s = setup([P1, P2].join('\n\n'));
    s.run(3, spoken('Good morning everyone and'));
    const held = s.run(5);
    const pos = s.run(4, spoken('welcome to our annual celebration'));
    expect(held).toBeLessThanOrEqual(5);
    expect(pos).toBeGreaterThanOrEqual(9);
    expect(pos).toBeLessThanOrEqual(10);
  });

  it('skipped paragraphs: jumps to the new paragraph once several of its words are heard', () => {
    const s = setup([P1, P2, P3, P4].join('\n\n'));
    s.run(3, spoken('Good morning everyone and welcome'));
    // The speaker skips paragraphs 2 and 3 and starts paragraph 4. Two words alone are not enough.
    const two = s.run(1.2, spoken('Thank you'));
    expect(two).toBeLessThan(8);
    const pos = s.run(3, spoken('for believing in this platform', 0, 0.4));
    const start4 = idx(s.words, 'Thank');
    expect(pos).toBeGreaterThan(start4 + 4);
    expect(pos).toBeLessThanOrEqual(start4 + 8);
  });

  it('skips forward over one paragraph too', () => {
    const s = setup([P1, P2, P3, P4].join('\n\n'));
    s.run(3, spoken('Good morning everyone and welcome'));
    const pos = s.run(4, spoken('Every single one of them reminded us'));
    const start3 = idx(s.words, 'Every');
    expect(pos).toBeGreaterThan(start3 + 5);
  });

  it('a phrase that appears twice: stays in the paragraph being read', () => {
    const again = 'We are proud of every one of you.';
    const s = setup([`Welcome friends. ${again} Let us begin the evening.`, P2, `Before we close, ${again} Good night.`].join('\n\n'));
    const pos = s.run(6, spoken(`Welcome friends ${again.replace('.', '')}`));
    expect(pos).toBeLessThan(12);
  });

  it('recognition wobble (a word revised one step back) never pulls the text backwards', () => {
    const s = setup([P1, P2].join('\n\n'));
    s.run(3, spoken('Good morning everyone and welcome to'));
    const before = s.engine.pos;
    s.noise('Good morning everyone and welcome'); // an interim result that lost its last word
    s.run(1);
    expect(s.engine.pos).toBeGreaterThanOrEqual(before - 0.01);
  });

  it('short pauses between sentences keep the sync', () => {
    const s = setup(`${P1} ${P2}`);
    s.run(6, spoken(P1));
    s.run(1.2); // a breath between sentences
    const pos = s.run(3, spoken('This year we received more'));
    const start = idx(s.words, 'This');
    expect(pos).toBeGreaterThanOrEqual(start + 4.5);
    expect(pos).toBeLessThanOrEqual(start + 6);
  });

  it('Tamil: follows recognised Tamil words, including changed endings', () => {
    const s = setup('அனைவருக்கும் காலை வணக்கம். இன்று நாம் ஒரு புதிய திட்டத்தை தொடங்குகிறோம்.\n\nஇந்த திட்டம் தமிழ்நாட்டின் இளைஞர்களுக்கானது.');
    const pos = s.run(5, spoken('அனைவருக்கும் காலை வணக்கம் இன்று நாம் ஒரு புதிய திட்டத்த'));
    expect(pos).toBeGreaterThanOrEqual(7);
    const stopped = s.run(1);
    s.run(6); // silence
    expect(s.engine.pos).toBeCloseTo(stopped, 1);
    expect(s.engine.pos).toBeLessThanOrEqual(9);
  });

  it('keeps pace with you, word for word, although recognition arrives half a second late', () => {
    const s = setup([P1, P2, P3].join('\n\n'), { delay: 0.5 });
    const gaps = [];
    s.run(14, spoken([P1, P2].join(' ')), (t, pos, said) => t > 2 && said > 3 && said < 28 && gaps.push(pos - said));
    const worst = Math.max(...gaps.map(Math.abs));
    const behind = -Math.min(...gaps);
    expect(behind).toBeLessThan(1.6); // never a line behind: at most about a word and a half
    expect(worst).toBeLessThan(2);
  });

  it('a slower and a faster speaker are both followed in parallel', () => {
    for (const gap of [0.7, 0.28]) {
      const s = setup([P1, P2].join('\n\n'), { delay: 0.6 });
      const gaps = [];
      // from the moment the first word has come back from recognition (it cannot follow before that)
      s.run(gap * 26 + 1, spoken([P1, P2].join(' '), 0, gap), (t, pos, said) => t > 1.5 && said < 26 && gaps.push(pos - said));
      expect(-Math.min(...gaps)).toBeLessThan(1.8);
      expect(Math.max(...gaps)).toBeLessThan(2.5);
    }
  });

  it('without any speech engine the text stays put, it never falls back to a timer', () => {
    const { words } = tokenize(textToDoc(P1));
    const engine = new PrompterEngine({ total: words.length, mode: 'voice' });
    engine.play(0);
    for (let i = 0; i < 300; i++) engine.tick(1 / 30, i / 30);
    expect(engine.pos).toBe(0);
  });
});
