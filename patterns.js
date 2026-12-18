export const STYLES = ['Default', 'Backbeat', 'Rock', 'Drum and Bass', 'EDM', 'Techno', 'House', 'Trip Hop', 'Dub', 'Hip Hop', 'Boom Bap', 'Free'];

const beats = [0, 4, 8, 12];
const eighths = [0, 2, 4, 6, 8, 10, 12, 14];
const offbeats = [2, 6, 10, 14];
const sixteenths = Array.from({ length: 16 }, (_, step) => step);
const voices = ['kick', 'snare', 'clap', 'closed-hat', 'open-hat', 'low-tom', 'rim', 'shaker'];

function velocityBetween(low, high, random) {
  return Math.max(1, Math.min(127, Math.round(low + random() * (high - low))));
}

export function starterVelocity(voice, step, bar, random) {
  const accent = {
    kick: step === 0 ? 116 : step === 8 ? 100 : 78,
    snare: step === 12 ? 118 : 102,
    clap: 84,
    'closed-hat': step % 4 === 0 ? 82 : 54,
    'open-hat': step === 14 ? 90 : 72,
    'low-tom': 84,
    rim: step === 2 ? 72 : 56,
    shaker: step % 8 === 7 ? 66 : 42,
  }[voice];
  if (accent === undefined) throw new Error('Choose a supported percussion voice.');
  const phrase = [0, -3, 2, -1][bar % 4];
  return velocityBetween(accent + phrase - 7, accent + phrase + 7, random);
}

export function createStylePhrase(random) {
  return { variant: Math.floor(random() * 4), fills: random() < 0.75, freeDensity: 0.08 + random() * 0.64 };
}

// Original rhythmic rules, not transcribed recordings. Timing comes only from the user's groove controls.
export function generateStyleBar(style, bar, phrase, random) {
  const pattern = Object.fromEntries(voices.map(voice => [voice, Array(16).fill(0)]));
  const add = (voice, steps, probability, low, high) => {
    for (const step of steps) {
      if (random() < probability) pattern[voice][step] = Math.max(pattern[voice][step], velocityBetween(low, high, random));
    }
  };
  const fill = phrase.fills && bar % 4 === 3;
  const alternate = bar % 2;
  const backbeat = (low, high) => {
    add('snare', [4], 1, low - 12, high - 12);
    add('snare', [12], 1, low, high);
  };
  const floorKick = (low, high) => {
    add('kick', [0], 1, low + 3, high + 1);
    add('kick', [8], 1, low, high);
    add('kick', [4, 12], 1, low - 18, high - 12);
  };
  const accentedHats = (steps, probability, low, high) => {
    for (const step of steps) {
      const accent = step % 4 === 0 ? 24 : step % 2 === 0 ? 0 : -10;
      add('closed-hat', [step], probability, low + accent, high + accent);
    }
  };
  switch (style) {
    case 'Default':
      break;
    case 'Backbeat':
      add('kick', [0], 1, 107, 124);
      add('kick', [8], 0.8, 86, 104);
      add('kick', [phrase.variant % 2 ? 10 : 6], 0.12, 68, 86);
      backbeat(104, 119);
      accentedHats(phrase.variant === 3 ? beats : eighths, 0.95, 55, 70);
      add('clap', [4, 12], 0.12, 70, 90);
      if (fill) add('low-tom', [14], 0.35, 75, 100);
      break;
    case 'Rock':
      add('kick', [0, 8], 1, 108, 125);
      add('kick', [[6, 10], [10, 14], [6, 14], [2, 10]][(phrase.variant + alternate) % 4], 0.55, 94, 115);
      backbeat(110, 125);
      accentedHats(fill ? [0, 2, 4, 6] : eighths, 0.98, 65, 81);
      add('open-hat', [14], 0.28, 85, 105);
      if (fill) {
        add('snare', [8, 10], 0.85, 85, 110);
        add('low-tom', [12, 13, 14, 15], 0.85, 85, 119);
      }
      break;
    case 'Drum and Bass':
      add('kick', [0, 10], 1, 108, 126);
      add('kick', alternate ? [7, 14] : [2, 15], 0.25, 82, 105);
      backbeat(111, 126);
      add('snare', [3, 7, 9, 15], 0.35, 25, 46);
      accentedHats(eighths, 0.95, 48, 69);
      add('closed-hat', [1, 5, 9, 13], phrase.variant < 2 ? 0.2 : 0.7, 32, 54);
      add('open-hat', [6, 14], 0.25, 65, 86);
      add('shaker', sixteenths, 0.18, 28, 48);
      add('clap', [4, 12], 0.12, 58, 78);
      if (fill) {
        add('snare', [13, 14, 15], 0.8, 65, 105);
        add('low-tom', [11], 0.4, 65, 90);
      }
      break;
    case 'EDM':
      floorKick(114, 126);
      add('clap', [4, 12], 1, 104, 119);
      add('snare', [4, 12], 0.45, 80, 100);
      add('closed-hat', offbeats, 0.98, 65, 85);
      add('open-hat', phrase.variant % 2 ? [6, 14] : [2, 10], 0.55, 76, 96);
      add('shaker', [3, 7, 11, 15], 0.12, 35, 52);
      if (fill) {
        for (let step = 8; step < 16; step++) add('snare', [step], 0.8, 55 + step * 3, 65 + step * 3);
      }
      break;
    case 'Techno':
      floorKick(110, 125);
      add('kick', alternate ? [7, 15] : [3, 11], 0.4, 40, 61);
      add('clap', [4, 12], 0.9, 95, 111);
      add('clap', [3, 7, 11, 15], 0.2, 28, 45);
      accentedHats(sixteenths, 0.78, 35, 58);
      add('open-hat', offbeats, 0.8, 72, 91);
      add('low-tom', alternate ? [3, 7, 11, 15] : [1, 5, 9, 13], 0.55, 42, 69);
      add('shaker', [1, 3, 5, 7, 9, 11, 13, 15], 0.4, 30, 55);
      add('rim', [7, 15], 0.18, 60, 80);
      if (fill) add('low-tom', [12, 13, 14, 15], 0.8, 65, 94);
      break;
    case 'House':
      floorKick(107, 121);
      add('kick', [alternate ? 6 : 14], 0.18, 70, 89);
      add('clap', [4, 12], 1, 96, 114);
      add('snare', [4, 12], 0.2, 65, 84);
      add('snare', [7], 0.18, 32, 50);
      add('closed-hat', offbeats, 0.95, 60, 79);
      add('open-hat', [6, 14], 0.65, 75, 94);
      add('shaker', [1, 3, 5, 7, 9, 11, 13, 15], 0.7, 30, 58);
      add('rim', alternate ? [7, 14] : [3, 10], 0.6, 55, 79);
      add('low-tom', [alternate ? 10 : 14], 0.2, 52, 74);
      if (fill) add('clap', [14, 15], 0.4, 60, 86);
      break;
    case 'Trip Hop':
      add('kick', [0], 1, 97, 113);
      add('kick', [8], 0.65, 78, 102);
      add('kick', alternate ? [7, 11] : [3, 15], 0.3, 63, 88);
      add('snare', [4], 1, 100, 116);
      add('rim', [12], 1, 85, 103);
      add('snare', [12], 0.25, 74, 95);
      add('snare', [11, 15], 0.23, 24, 43);
      add('closed-hat', offbeats, 0.8, 37, 56);
      add('closed-hat', beats, 0.25, 28, 49);
      add('closed-hat', [3, 7, 15], 0.12, 25, 44);
      add('open-hat', [6, 14], 0.17, 52, 73);
      add('low-tom', [9, 13], 0.15, 40, 63);
      add('shaker', [3, 11], 0.2, 27, 46);
      if (fill) add('snare', [13, 14, 15], 0.3, 30, 56);
      break;
    case 'Dub': {
      const steppers = phrase.variant === 3;
      add('kick', steppers ? beats : [8], 1, steppers ? 92 : 103, steppers ? 103 : 119);
      add('rim', [8], 1, 91, 109);
      add('snare', [8], 0.12, 62, 85);
      if (!(phrase.variant === 2 && bar % 4 === 1)) {
        for (const step of eighths) add('closed-hat', [step], 0.85, step % 4 === 2 ? 62 : 42, step % 4 === 2 ? 80 : 60);
        add('open-hat', [6, 14], 0.5, 61, 81);
        add('shaker', [6, 14], 0.15, 30, 49);
      }
      if (fill) {
        add('rim', [12, 14, 15], 0.4, 54, 83);
        add('low-tom', [13, 15], 0.3, 60, 84);
      }
      break;
    }
    case 'Hip Hop':
      add('kick', [0], 1, 107, 124);
      add('kick', [8, 10], 0.6, 89, 113);
      add('kick', alternate ? [7, 15] : [2, 6], 0.3, 79, 103);
      add('kick', [9], 0.18, 40, 64);
      backbeat(103, 120);
      add('snare', [15], 0.35, 25, 45);
      accentedHats(eighths, 0.88, 42, 68);
      add('closed-hat', [1, 3, 5, 7, 9, 11, 13, 15], phrase.variant < 2 ? 0.2 : 0.4, 30, 62);
      add('open-hat', [6, 10, 14], 0.2, 67, 87);
      add('clap', [4, 12], 0.3, 65, 86);
      add('rim', [3, 11], 0.16, 50, 72);
      add('low-tom', [9, 15], 0.12, 45, 68);
      if (alternate && phrase.fills) add('clap', [13, 14, 15], 0.35, 48, 78);
      break;
    case 'Boom Bap':
      add('kick', [0], 1, 111, 125);
      add('kick', [8], 0.45, 95, 108);
      add('kick', [[6, 10], [7, 10], [6, 14], [3, 10]][(phrase.variant + alternate) % 4], 0.85, 78, 99);
      add('kick', [alternate ? 15 : 9], 0.18, 44, 63);
      backbeat(112, 125);
      add('snare', [3, 11], 0.22, 24, 42);
      accentedHats(eighths, 0.93, 38, 53);
      add('open-hat', [14], 0.18, 55, 72);
      add('rim', [alternate ? 11 : 3], 0.12, 36, 53);
      add('shaker', [6, 14], 0.12, 24, 40);
      if (fill) add('snare', [15], 0.35, 37, 57);
      break;
    case 'Free':
      for (const voice of voices) add(voice, sixteenths, phrase.freeDensity, 1, 127);
      break;
    default:
      throw new Error('Choose a supported randomization style.');
  }
  return pattern;
}
