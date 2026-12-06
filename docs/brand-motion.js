const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

for (const brand of document.querySelectorAll('.brand-home')) {
  const icon = brand.querySelector('img');
  if (!icon) continue;

  let rotation;
  let exitPending = false;

  function spin() {
    if (reducedMotion.matches || rotation?.playState === 'running') return;

    rotation = icon.animate(
      [{ transform: 'rotate(0turn)' }, { transform: 'rotate(1turn)' }],
      { duration: 760, easing: 'cubic-bezier(.55, 0, .45, 1)' },
    );
    rotation.onfinish = () => {
      if (!exitPending) return;

      exitPending = false;
      spin();
    };
  }

  brand.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch') spin();
  });
  brand.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'touch' || reducedMotion.matches) return;

    if (rotation?.playState === 'running') {
      exitPending = true;
      return;
    }
    spin();
  });
  brand.addEventListener('focus', () => {
    if (brand.matches(':focus-visible')) spin();
  });
}
