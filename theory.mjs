export const keys = ['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
export const degrees = ['I','ii','iii','IV','V','vi','vii°'];
const offsets = [0, 2, 4, 5, 7, 9, 11];
const qualities = ['', 'm', 'm', '', '', 'm', 'dim'];
const letters = ['C','D','E','F','G','A','B'];
const naturals = [0,2,4,5,7,9,11];
const wrap = (value) => ((value % 12) + 12) % 12;

export const inKey = (index) => ({ kind: 'scale', index });
export const borrowed = (index) => ({ kind: 'borrowed', index });
export const dominant = (index) => ({ kind: 'dominant', index });
export const sameChord = (a, b) => a.kind === b.kind && a.index === b.index;

export function chordFor(key, { kind, index }) {
  const tonicLetter = letters.indexOf(key[0]);
  const tonic = naturals[tonicLetter] + (key.includes('♯') ? 1 : key.includes('♭') ? -1 : 0);
  let letter = (tonicLetter + index) % 7;
  let pitch = tonic + offsets[index];
  let quality = qualities[index];
  let roman = degrees[index];
  let type = 'In key';
  if (kind === 'borrowed') {
    quality = index === 3 ? 'm' : '';
    if (index !== 3) pitch--;
    roman = { 3: 'iv', 5: '♭VI', 6: '♭VII' }[index];
    type = 'Borrowed from parallel minor';
  }
  if (kind === 'dominant') {
    pitch += 7;
    letter = (letter + 4) % 7;
    quality = '7';
    roman = 'V⁷/' + degrees[index];
    type = 'Secondary dominant';
  }
  const accidental = wrap(pitch - naturals[letter] + 6) - 6;
  const root = letters[letter] + (accidental < 0 ? '♭'.repeat(-accidental) : '♯'.repeat(accidental));
  return { name: root + quality, root, roman, type, pitch: wrap(pitch), quality };
}

const openShapes = {
  '0:': [-1,3,2,0,1,0], '2:': [-1,-1,0,2,3,2], '4:': [0,2,2,1,0,0],
  '7:': [3,2,0,0,0,3], '9:': [-1,0,2,2,2,0], '5:': [-1,-1,3,2,1,1],
  '2:m': [-1,-1,0,2,3,1], '4:m': [0,2,2,0,0,0], '9:m': [-1,0,2,2,1,0],
  '0:7': [-1,3,2,3,1,0], '2:7': [-1,-1,0,2,1,2], '4:7': [0,2,0,1,0,0],
  '7:7': [3,2,0,0,0,1], '9:7': [-1,0,2,0,2,0], '11:7': [-1,2,1,2,0,2],
  '5:m': [-1,-1,3,1,1,1],
};
const movable = {
  '': [[0,2,2,1,0,0], [-1,0,2,2,2,0]],
  m: [[0,2,2,0,0,0], [-1,0,2,2,1,0]],
  '7': [[0,2,0,1,0,0], [-1,0,2,0,2,0]],
  dim: [[0,1,2,0,-1,-1], [-1,0,1,2,1,-1]],
};

export const tuning = [40,45,50,55,59,64];

export function voicing({ pitch, quality }) {
  const open = openShapes[pitch + ':' + quality];
  if (open) return open;
  const eFret = wrap(pitch - 4);
  const aFret = wrap(pitch - 9);
  const onE = eFret <= aFret;
  return movable[quality][onE ? 0 : 1].map((fret) => fret < 0 ? fret : fret + (onE ? eFret : aFret));
}

const chordIntervals = {
  '': { 0: [0, 'R'], 4: [2, '3'], 7: [4, '5'] },
  m: { 0: [0, 'R'], 3: [2, '♭3'], 7: [4, '5'] },
  dim: { 0: [0, 'R'], 3: [2, '♭3'], 6: [4, '♭5'] },
  '7': { 0: [0, 'R'], 4: [2, '3'], 7: [4, '5'], 10: [6, '♭7'] },
};

export function chordTone(chord, string, fret) {
  const pitch = tuning[string] + fret;
  const [distance, interval] = chordIntervals[chord.quality][wrap(pitch - chord.pitch)];
  const letter = (letters.indexOf(chord.root[0]) + distance) % 7;
  const accidental = wrap(pitch - naturals[letter] + 6) - 6;
  const note = letters[letter] + (accidental < 0 ? '♭'.repeat(-accidental) : '♯'.repeat(accidental));
  return { note, interval, pitch };
}
