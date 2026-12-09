import { borrowed, dominant, inKey, sameChord } from './theory.mjs';

export function chordOptions(current, following, name) {
  const available = [
    { spec: current, label: 'Current chord', detail: 'The chord currently in this bar.' },
    { spec: inKey(3), label: 'In key', detail: 'The major subdominant, built on scale degree four.' },
    { spec: borrowed(3), label: 'Borrowed minor', detail: 'Borrow the minor subdominant from the parallel minor key.' },
  ];
  if (following.kind === 'scale' && following.index > 0 && following.index < 6) {
    available.push({
      spec: dominant(following.index),
      label: 'Secondary dominant',
      detail: 'A dominant seventh that leads into ' + name(following) + '.',
    });
  } else {
    available.push({
      spec: borrowed(5),
      label: 'Borrowed major',
      detail: 'The major chord built on the lowered sixth degree of the parallel minor key.',
    });
  }
  const inKeyAlternative = { spec: inKey(5), label: 'In key', detail: 'The relative minor chord, built on scale degree six.' };
  if (sameChord(available[1].spec, current)) available[1] = inKeyAlternative;
  return available.filter((choice, index) =>
    available.findIndex((other) => sameChord(other.spec, choice.spec)) === index);
}

function button(label, className, callback) {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = className;
  node.setAttribute('aria-label', label);
  node.addEventListener('click', callback);
  return node;
}

function textPart(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function drawMap(container, { previous, following, options, chord, selection, audition, choose }) {
  function node(spec, subtitle, className, onClick) {
    const { name } = chord(spec);
    const control = button('Hear ' + name + ', ' + subtitle, 'map-node ' + className, onClick);
    control.append(textPart('strong', name), textPart('small', subtitle));
    return control;
  }
  const nodes = [
    node(previous, 'Previous', 'map-start', () => audition([previous])),
    ...options.map((choice) => {
      const { spec, label } = choice;
      const left = button('Hear ' + chord(previous).name + ' to ' + chord(spec).name,
        'map-edge map-in', () => choose(choice, [previous, spec]));
      const middle = node(spec, label, 'map-branch',
        () => choose(choice, [spec]));
      middle.dataset.option = options.indexOf(choice);
      middle.setAttribute('aria-pressed', String(selection !== null && sameChord(selection, spec)));
      const right = button('Hear ' + chord(spec).name + ' to ' + chord(following).name,
        'map-edge map-out', () => choose(choice, [spec, following]));
      const row = document.createElement('div');
      row.className = 'map-row';
      row.classList.toggle('map-selected', selection !== null && sameChord(selection, spec));
      row.append(left, middle, right);
      return row;
    }),
    node(following, 'Next', 'map-end', () => audition([following])),
  ];
  container.style.setProperty('--map-rows', options.length);
  container.replaceChildren(...nodes);
}
