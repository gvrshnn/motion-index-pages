const motion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

export function makeInteractiveTitle(heading, title) {
  let current;
  let letters = [];
  const active = new Map();
  const running = new Set();

  function play(element, frames, options, slot) {
    const animation = element.animate(frames, options);
    running.add(animation);
    animation.finished.catch(() => {}).finally(() => {
      running.delete(animation);
      if (slot && active.get(slot) === animation) active.delete(slot);
    });
    return animation;
  }

  function cancelMotion() {
    for (const animation of running) animation.cancel();
    running.clear();
    active.clear();
  }

  function render() {
    cancelMotion();
    letters = [];
    if (!motion.matches) {
      heading.removeAttribute('aria-label');
      title.textContent = current;
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const part of current.split(/(\s+)/u)) {
      if (!part || /^\s+$/u.test(part)) {
        fragment.append(part);
        continue;
      }
      const word = document.createElement('span');
      word.className = 'title-word';
      word.setAttribute('aria-hidden', 'true');
      const characters = segmenter ? Array.from(segmenter.segment(part), item => item.segment) : Array.from(part);
      for (const character of characters) {
        const letter = document.createElement('span');
        letter.className = 'title-letter';
        letter.dataset.index = letters.length;
        const face = document.createElement('span');
        face.textContent = character;
        const next = face.cloneNode(true);
        next.className = 'title-letter-next';
        letter.append(face, next);
        word.append(letter);
        letters.push(letter);
      }
      fragment.append(word);
    }
    heading.setAttribute('aria-label', current);
    title.replaceChildren(fragment);
  }

  title.addEventListener('pointerover', event => {
    if (!motion.matches || event.pointerType !== 'mouse') return;
    const letter = event.target.closest('.title-letter');
    if (!letter || letter.contains(event.relatedTarget) || active.has(letter)) return;
    const [face, next] = letter.children;
    const bounds = letter.getBoundingClientRect();
    const open = 'inset(-.12em -.2em -.16em)';
    const options = { duration: 440, easing: 'cubic-bezier(.22, 1, .36, 1)' };

    active.set(letter, play(face, [
      { translate: '0 0', clipPath: open },
      { translate: '0 -100%', clipPath: 'inset(100% -.2em -.16em)' },
    ], options, letter));
    play(next, [
      { translate: '0 100%', clipPath: 'inset(-.12em -.2em 100%)', opacity: 1 },
      { translate: '0 0', clipPath: open, opacity: 1 },
    ], options);

    const center = Number(letter.dataset.index);
    for (const offset of [-2, -1, 1, 2]) {
      const neighbor = letters[center + offset];
      const distance = Math.abs(offset);
      if (!neighbor || active.has(neighbor) || Math.abs(neighbor.getBoundingClientRect().top - bounds.top) > 2) continue;
      play(neighbor, [
        { translate: '0 0' },
        { translate: distance === 1 ? '0 -.058em' : '0 -.026em', offset: .36 },
        { translate: '0 0' },
      ], { duration: 390, delay: distance * 27, easing: 'ease-out' });
    }
  });

  motion.addEventListener('change', render);
  return text => {
    if (text === current) return;
    current = text;
    render();
  };
}
