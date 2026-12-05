const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const easeOut = 'cubic-bezier(.22, 1, .36, 1)';

export function reveal(element, { heading = false, delay = 0 } = {}) {
  if (!element || reduceMotion.matches || typeof element.animate !== 'function') return;
  const frames = heading ? [
    { clipPath: 'inset(0 0 100% 0)', transform: 'translateY(.17em)' },
    { clipPath: 'inset(0 0 0 0)', transform: 'translateY(0)' },
  ] : [
    { opacity: .35, transform: 'translateY(18px)' },
    { opacity: 1, transform: 'translateY(0)' },
  ];
  element.animate(frames, { duration: heading ? 620 : 500, delay, easing: easeOut, fill: 'backwards' });
}

const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
  let index = 0;
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    observer.unobserve(entry.target);
    if (entry.target.matches(':focus-within')) continue;
    reveal(entry.target, { delay: Math.min(index++, 3) * 55 });
  }
}, { threshold: .12 }) : null;

export function revealOnScroll(element) {
  if (element && !reduceMotion.matches) observer?.observe(element);
}
