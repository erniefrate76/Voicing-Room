import { keys, degrees, chordFor, inKey, borrowed, dominant, sameChord, voicing, chordTone } from './theory.mjs';
import { enableAudio, pluck, strum, tick } from './audio.mjs';
import { chordOptions, drawMap } from './chord-map.mjs';

const el = (id) => document.getElementById(id);
const keySelect = el('key');
const tempo = el('tempo');
const lessons = {
  borrowed: { sequence: [0,3,4,0], replacement: borrowed(3) },
  dominant: { sequence: [0,1,4,0], replacement: dominant(4) },
};
let original = lessons.borrowed.sequence.map(inKey);
let variation = original.slice();
let version = 'original';
let mode = 'explore';
let selected = 1;
let active = -1;
let nextBar = 0;
let running = false;
let schedule = [];
let generation = 0;
let stopPreview;
let previewTimeout;
let countMessage = '';
let editor = 'map';
let mapChoice = null;
let mapPreview = false;
let stringLesson = false;
let lessonPreview = -1;
let auditionGeneration = 0;
const stringIndex = 3;
const lessonSteps = [{ note: 'A', fret: 2 }, { note: 'A♭', fret: 1 }, { note: 'G', fret: 0 }];
const range = el('range');

for (let start = 0; start < 3; start++) {
  for (let end = start + 1; end <= 3; end++) {
    if (start || end !== 3) range.add(new Option((start + 1) + '–' + (end + 1), start + ':' + end));
  }
}
const playRange = () => range.value.split(':').map(Number);
function followingBar(index) {
  const [first, last] = playRange();
  if (index < first || index > last) return first;
  if (index < last) return index + 1;
  return el('loop').checked ? first : -1;
}
function clearContext() {
  stringLesson = false;
  mapChoice = null;
  mapPreview = false;
}
function startAtSelection(index) {
  const [first, last] = playRange();
  if (index < first || index > last) range.value = '0:3';
  nextBar = index;
}

keys.forEach((key) => keySelect.add(new Option(key + ' major', key)));
const chord = (spec) => chordFor(keySelect.value, spec);
const current = () => version === 'original' ? original : variation;
const hasVariation = () => original.some((item, index) => !sameChord(item, variation[index]));
const detailIndex = () => active >= 0 ? active : selected;

function drawShape(container, item, isTracked, showName = false) {
  const { name, roman, type } = item;
  const shape = voicing(item);
  const fretted = shape.filter((value) => value > 0);
  const start = Math.max(1, Math.max(...fretted) > 4 ? Math.min(...fretted) : 1);
  const canvas = document.createElement('canvas');
  canvas.width = 416;
  canvas.height = 308;
  canvas.setAttribute('role', 'img');
  const labels = el('shape-labels').value;
  const values = shape.map((fret, string) => {
    if (fret < 0) return '×';
    if (labels === 'frets') return String(fret);
    const tone = chordTone(item, string, fret);
    return labels === 'notes' ? tone.note : tone.interval;
  });
  canvas.setAttribute('aria-label', name + ', low E through high E: ' + shape.map((fret, index) =>
    fret < 0 ? 'muted' : 'fret ' + fret + (labels === 'frets' ? '' : ', ' + values[index])).join('; '));
  const g = canvas.getContext('2d');
  g.scale(2, 2);
  g.textAlign = 'center';
  g.font = '11px system-ui';
  g.strokeStyle = '#6e8289';
  g.fillStyle = '#b0bec4';
  const top = 26;
  const left = 34;
  const row = 24;
  const col = 28;
  for (let line = 0; line <= 4; line++) {
    g.lineWidth = line === 0 && start === 1 ? 3 : 1;
    g.beginPath();
    g.moveTo(left, top + line * row);
    g.lineTo(left + 5 * col, top + line * row);
    g.stroke();
  }
  g.lineWidth = 1;
  if (start > 1) g.fillText(start, 15, top + 15);
  shape.forEach((fret, index) => {
    const x = left + index * col;
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x, top + 4 * row);
    g.stroke();
    g.fillStyle = '#b0bec4';
    g.fillText(['E','A','D','G','B','E'][index], x, 143);
    const tracked = isTracked && index === stringIndex;
    if (fret < 0) {
      g.fillText('×', x, 16);
      return;
    }
    const y = fret === 0 ? 13 : top + (fret - start + .5) * row;
    if (!fret && !tracked && labels === 'frets') {
      g.fillText('○', x, 17);
      return;
    }
    g.fillStyle = tracked ? '#f4c48d' : '#a9edc8';
    g.beginPath();
    g.arc(x, y, labels === 'frets' ? 8 : 10, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#10261f';
    g.fillText(values[index], x, y + 4);
  });
  const summary = document.createElement('p');
  summary.textContent = isTracked ? 'G string · ' + chordTone(item, stringIndex, shape[stringIndex]).note +
    ' · fret ' + shape[stringIndex] : values.join('  ·  ');
  summary.classList.toggle('shape-track', isTracked);
  const shapeName = document.createElement('p');
  shapeName.className = 'shape-name';
  shapeName.textContent = 'Next · ' + name;
  container.replaceChildren(...(showName ? [shapeName, canvas, summary] : [canvas, summary]));
}

function renderTimeline() {
  const timeline = el('timeline');
  if (!timeline.children.length) {
    current().forEach((_, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'bar';
      button.innerHTML = '<span class="bar-num"></span><span class="name"></span><span class="degree"></span>';
      button.firstElementChild.textContent = 'Bar ' + (index + 1);
      button.addEventListener('click', () => {
        endPlayback();
        selected = index;
        mapChoice = null;
        mapPreview = false;
        startAtSelection(index);
        render();
      });
      timeline.append(button);
    });
  }
  current().forEach((spec, index) => {
    const item = chord(spec);
    const button = timeline.children[index];
    button.children[1].textContent = item.name;
    button.children[2].textContent = item.roman;
    button.setAttribute('aria-pressed', String(index === selected));
    button.classList.toggle('changed', !sameChord(spec, original[index]));
    button.classList.toggle('sounding', index === active || index === lessonPreview);
  });
}

function setChord(spec) {
  endPlayback();
  clearContext();
  if (version === 'original') {
    original[selected] = spec;
    variation[selected] = spec;
  } else {
    variation[selected] = spec;
    if (!hasVariation()) version = 'original';
  }
  nextBar = playRange()[0];
  render();
}

function setVariation(spec) {
  endPlayback();
  clearContext();
  variation[selected] = spec;
  version = hasVariation() ? 'variation' : 'original';
  nextBar = playRange()[0];
  render();
  el(version).focus();
}

function renderMap() {
  const sequence = current();
  const previous = sequence[(selected + 3) % 4];
  const following = sequence[(selected + 1) % 4];
  const options = chordOptions(sequence[selected], following, (spec) => chord(spec).name);
  const selectedChoice = options.find(({spec}) => mapChoice && sameChord(spec, mapChoice));
  const selectedSpec = selectedChoice?.spec ?? null;
  const container = el('chord-map');
  drawMap(container, {
    previous, following, options, chord, selection: selectedSpec,
    audition: (specs) => {
      mapPreview = false;
      audition(specs);
    },
    choose: ({ spec }, specs) => {
      mapChoice = spec;
      mapPreview = true;
      const focused = Array.from(container.querySelectorAll('button')).indexOf(document.activeElement);
      renderMap();
      container.querySelectorAll('button')[focused]?.focus();
      audition(specs);
    },
  });
  el('map-detail').textContent = selectedChoice?.detail ?? 'Choose a branch to try it in your variation.';
  el('apply-map').disabled = selectedSpec === null || sameChord(selectedSpec, variation[selected]);
}

function renderPalette() {
  const picked = current()[selected];
  const options = degrees.map((_, index) => {
    const spec = inKey(index);
    const item = chord(spec);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice';
    btn.setAttribute('aria-pressed', String(sameChord(picked, spec)));
    btn.innerHTML = '<span></span><small></small>';
    btn.firstElementChild.textContent = item.name;
    btn.lastElementChild.textContent = item.roman;
    btn.addEventListener('click', () => {
      setChord(spec);
      el('palette').children[index]?.focus();
    });
    return btn;
  });
  el('palette').replaceChildren(...options);
  const target = current()[(selected + 1) % 4];
  const targetChord = chord(target);
  const alternative = [
    [borrowed(3), 'Borrow the minor subdominant from the parallel minor key.'],
    [borrowed(5), 'Borrow the lowered sixth chord from the parallel minor key.'],
  ];
  if (target.kind === 'scale' && target.index > 0 && target.index < 6) {
    alternative.unshift([dominant(target.index), 'Add a dominant seventh that leads into ' + targetChord.name + '.']);
  }
  const heading = document.createElement('h3');
  heading.textContent = 'Try a substitution';
  const rows = alternative.map(([spec, description]) => {
    const btn = document.createElement('button');
    const item = chord(spec);
    btn.type = 'button';
    btn.className = 'suggestion';
    btn.innerHTML = '<strong></strong><span></span>';
    btn.firstElementChild.textContent = item.name;
    btn.lastElementChild.textContent = description;
    btn.disabled = sameChord(picked, spec);
    btn.addEventListener('click', () => {
      setVariation(spec);
    });
    return btn;
  });
  el('suggestions').replaceChildren(heading, ...rows);
}

function renderPlayback() {
  renderTimeline();
  const index = lessonPreview >= 0 ? lessonPreview : detailIndex();
  const showingMapChoice = mode === 'explore' && editor === 'map' && mapPreview && !running;
  const currentChord = chord(showingMapChoice ? mapChoice : current()[index]);
  const track = stringLesson && version === 'variation' && !showingMapChoice;
  drawShape(el('shape'), currentChord, track && index < lessonSteps.length);
  el('shape-heading').textContent = currentChord.name + ' guitar shape';
  el('shape-type').textContent = currentChord.roman + ' · ' + currentChord.type;
  const nextIndex = followingBar(index);
  const nextShape = el('next-shape');
  nextShape.hidden = mode !== 'practice' || nextIndex < 0;
  if (!nextShape.hidden) drawShape(nextShape, chord(current()[nextIndex]), track && nextIndex < lessonSteps.length, true);
  const next = el('next-chord');
  next.hidden = !nextShape.hidden;
  next.textContent = nextIndex < 0 ? 'Last bar' : 'Next · ' + chord(current()[nextIndex]).name;
  el('string-lesson').hidden = !stringLesson;
  for (const [step, button] of Array.from(el('string-notes').children).entries()) {
    button.classList.toggle('is-current', track && index === step);
  }
  el('play').innerHTML = running ? '<span aria-hidden="true">Ⅱ</span> Pause' : '<span aria-hidden="true">▶︎</span> Play';
  el('progression-info').textContent = countMessage || (mode === 'practice'
    ? 'Play along and watch for the next chord.' : 'Select a bar to edit its chord.');
}

function render() {
  document.body.classList.toggle('practice', mode === 'practice');
  el('heading').textContent = mode === 'practice' ? 'Practice' : 'Progression workspace';
  el('intro').textContent = mode === 'practice' ? 'Play along at a tempo that feels comfortable.' :
    'Build a progression, change one chord, and hear what it does.';
  document.querySelectorAll('.mode').forEach((button) =>
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
  el('variation').disabled = !hasVariation();
  ['original', 'variation'].forEach((item) => el(item).setAttribute('aria-pressed', String(item === version)));
  el('bar-label').textContent = 'Editing bar ' + (selected + 1) + ' of the ' + version;
  el('editor-heading').textContent = editor === 'map' ? 'Chord Map' : 'Chord palette';
  el('show-map').setAttribute('aria-pressed', String(editor === 'map'));
  el('show-palette').setAttribute('aria-pressed', String(editor === 'palette'));
  el('map-panel').hidden = editor !== 'map';
  el('palette-panel').hidden = editor !== 'palette';
  renderPlayback();
  if (mode === 'explore') {
    if (editor === 'map') renderMap();
    else renderPalette();
  }
}

function audition(specs, { noteOnly = false, trackLine = false, steps = [] } = {}) {
  endPlayback();
  const ticket = auditionGeneration;
  renderPlayback();
  enableAudio().then((audio) => {
    if (ticket !== auditionGeneration) return;
    const start = audio.currentTime + .05;
    const beat = Math.max(.5, 60 / Number(tempo.value));
    const timers = [];
    const stops = specs.map((spec, index) => {
      const item = chord(spec);
      const time = start + beat * index;
      const duration = beat * .8;
      if (trackLine) timers.push(setTimeout(() => {
        lessonPreview = steps[index] ?? index;
        renderPlayback();
      }, (time - audio.currentTime) * 1000));
      return noteOnly ? pluck(chordTone(item, stringIndex, voicing(item)[stringIndex]).pitch, time, duration)
        : strum(item, time, duration);
    });
    stopPreview = () => {
      timers.forEach(clearTimeout);
      stops.forEach((stop) => stop());
    };
    previewTimeout = setTimeout(() => {
      stopPreview = undefined;
      lessonPreview = -1;
      renderPlayback();
    }, (beat * specs.length + .18) * 1000);
  }).catch((error) => {
    if (ticket !== auditionGeneration) return;
    el('status').textContent = error.message;
    el('progression-info').textContent = error.message;
  });
}

function stopAudition() {
  auditionGeneration++;
  lessonPreview = -1;
  clearTimeout(previewTimeout);
  stopPreview?.();
  stopPreview = undefined;
}

function endPlayback() {
  generation++;
  running = false;
  countMessage = '';
  active = -1;
  schedule.forEach((cancel) => cancel());
  schedule = [];
  stopAudition();
}

function later(cb, milliseconds) {
  const timer = setTimeout(cb, milliseconds);
  schedule.push(() => clearTimeout(timer));
}

async function play() {
  if (running) {
    nextBar = active >= 0 ? active : nextBar;
    endPlayback();
    renderPlayback();
    return;
  }
  mapPreview = false;
  stopAudition();
  const attempt = ++generation;
  try {
    const audio = await enableAudio();
    if (generation !== attempt) return;
    running = true;
    const beat = 60 / Number(tempo.value);
    const barTime = 4 * beat;
    const countIn = el('count').checked ? 4 : 0;
    let start = audio.currentTime + .08;
    for (let beatIndex = 0; beatIndex < countIn; beatIndex++) {
      schedule.push(tick(start + beatIndex * beat, beatIndex === 0));
      later(() => {
        countMessage = 'Count-in · ' + (beatIndex + 1);
        renderPlayback();
      }, (start + beatIndex * beat - audio.currentTime) * 1000);
    }
    start += countIn * beat;
    function playBar(index, time) {
      const remaining = Math.max(0, time - audio.currentTime);
      const cancelNotes = [strum(chord(current()[index]), time, Math.min(barTime / 2, 1.35)),
        strum(chord(current()[index]), time + beat * 2, Math.min(barTime / 2, 1.35))];
      const cancel = () => cancelNotes.forEach((stop) => stop());
      schedule.push(cancel);
      later(() => {
        active = index;
        countMessage = '';
        renderPlayback();
      }, remaining * 1000);
      const next = followingBar(index);
      later(() => {
        schedule = [cancel];
        if (next < 0) {
          later(() => { endPlayback(); nextBar = playRange()[0]; renderPlayback(); }, 110);
        } else {
          playBar(next, Math.max(time + barTime, audio.currentTime + .015));
        }
      }, Math.max(0, (time + barTime - audio.currentTime) * 1000 - 110));
    }
    playBar(nextBar, start);
    renderPlayback();
  } catch (error) {
    if (generation !== attempt) return;
    endPlayback();
    el('status').textContent = error.message;
    renderPlayback();
    el('progression-info').textContent = error.message;
  }
}

el('play').addEventListener('click', play);
el('reset-play').addEventListener('click', () => {
  endPlayback();
  mapChoice = null;
  mapPreview = false;
  [nextBar] = playRange();
  selected = nextBar;
  render();
});
el('listen').addEventListener('click', () => {
  const spec = mode === 'explore' && editor === 'map' && mapPreview && !running
    ? mapChoice : current()[detailIndex()];
  audition([spec]);
});
el('show-map').addEventListener('click', () => { editor = 'map'; render(); });
el('show-palette').addEventListener('click', () => { editor = 'palette'; mapPreview = false; render(); });
el('apply-map').addEventListener('click', () => { if (mapChoice) setVariation(mapChoice); });
el('shape-labels').addEventListener('change', renderPlayback);
range.addEventListener('change', () => {
  endPlayback();
  mapPreview = false;
  mapChoice = null;
  [nextBar] = playRange();
  selected = nextBar;
  render();
});
function hearLesson(steps, noteOnly) {
  version = 'variation';
  mapPreview = false;
  render();
  audition(steps.map((index) => variation[index]), { noteOnly, trackLine: true, steps });
}
for (const [index, {note, fret}] of lessonSteps.entries()) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'string-note';
  button.setAttribute('aria-label', 'Hear ' + note + ' on the G string, fret ' + fret);
  const pitch = document.createElement('strong');
  pitch.textContent = note;
  const tab = document.createElement('small');
  tab.textContent = 'Fret ' + fret;
  button.append(pitch, tab);
  button.addEventListener('click', () => hearLesson([index], true));
  el('string-notes').append(button);
}
el('hear-line').addEventListener('click', () => hearLesson([0,1,2], true));
el('hear-line-chords').addEventListener('click', () => hearLesson([0,1,2], false));
tempo.addEventListener('input', () => { el('bpm').textContent = tempo.value + ' BPM'; });
tempo.addEventListener('change', () => {
  if (!running) return;
  nextBar = active >= 0 ? active : nextBar;
  endPlayback();
  play();
});
el('loop').addEventListener('change', renderPlayback);
keySelect.addEventListener('change', () => { endPlayback(); clearContext(); nextBar = playRange()[0]; render(); });
document.querySelectorAll('[data-mode]').forEach((button) => button.addEventListener('click', () => {
  mode = button.dataset.mode;
  mapPreview = false;
  render();
}));
document.querySelectorAll('[data-version]').forEach((button) => button.addEventListener('click', () => {
  const wasRunning = running;
  endPlayback();
  nextBar = playRange()[0];
  mapChoice = null;
  mapPreview = false;
  version = button.dataset.version;
  render();
  if (wasRunning) play();
}));
document.querySelectorAll('[data-lesson]').forEach((button) => button.addEventListener('click', () => {
  endPlayback();
  clearContext();
  const lessonName = button.dataset.lesson;
  if (lessonName === 'string') {
    keySelect.value = 'C';
    original = [3,3,0,0].map(inKey);
    variation = [inKey(3), borrowed(3), inKey(0), inKey(0)];
    stringLesson = true;
    version = 'variation';
    range.value = '0:2';
    selected = 1;
  } else {
    const lesson = lessons[lessonName];
    original = lesson.sequence.map(inKey);
    variation = original.slice();
    variation[1] = lesson.replacement;
    version = 'original';
    range.value = '0:3';
    selected = 1;
  }
  nextBar = playRange()[0];
  mode = 'explore';
  render();
  if (stringLesson) el('hear-line').focus();
  else el('original').focus();
}));
render();
