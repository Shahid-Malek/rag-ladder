const OPEN_MS = 520,
  CLOSE_MS = 400,
  FADE_MS = 200,
  // Past this, the plain stage list is shown without the pinned scroll.
  LOAD_LIMIT_MS = 1500;

const motionReady = () =>
  Promise.race([
    import('./pipeline').then(({ loadMotion }) =>
      Promise.all([loadMotion(), document.fonts.ready]),
    ),
    new Promise((_, reject) => setTimeout(reject, LOAD_LIMIT_MS)),
  ]).then(
    () => true,
    () => false,
  );
// A smooth scroll still under way would carry on past the new layout.
const stopScrolling = () => scrollTo({ top: scrollY, behavior: 'instant' });

export function mountPipelineExplorer(root: HTMLElement) {
  const fixed = root.dataset.fixedLevel;
  const cards = [
    ...root.querySelectorAll<HTMLButtonElement>('[data-level-open]'),
  ];
  const parts = [
    ...root.querySelectorAll<HTMLElement>('[data-explorer-panel]'),
  ];
  const cardOf = (slug: string) =>
    cards.find((card) => card.dataset.levelOpen === slug)!;
  const panelOf = (slug: string) =>
    root.querySelector<HTMLElement>(`#${slug}-panel`)!;
  const media = matchMedia('(prefers-reduced-motion:no-preference)');
  const animated = () => media.matches && !document.hidden;
  let version = 0,
    dispose: (() => void) | undefined,
    animations: Animation[] = [];
  const shells = new Set<HTMLElement>();
  // The open level lives in the markup, where the inline script can set it before paint.
  const current = () => fixed || root.dataset.open || '';

  // Every action starts here: whatever was running stops and leaves nothing behind.
  function begin() {
    version++;
    dispose?.();
    dispose = undefined;
    animations.forEach((animation) => animation.cancel());
    animations = [];
    shells.forEach((shell) => shell.remove());
    shells.clear();
    root.classList.remove('is-mounting');
    return version;
  }
  async function play(
    element: Element,
    frames: Keyframe[],
    duration: number,
    options: KeyframeAnimationOptions = {},
  ) {
    const easing = getComputedStyle(document.documentElement)
      .getPropertyValue('--ease-smooth')
      .trim();
    const animation = element.animate(frames, { duration, easing, ...options });
    animations.push(animation);
    try {
      await animation.finished;
    } catch {
      /* Cancelled by a newer action. */
    }
  }

  // Applies the final layout at once; motion is only ever drawn on top of it.
  function show(slug: string) {
    if (slug) root.dataset.open = slug;
    else delete root.dataset.open;
    cards.forEach((card) =>
      card.setAttribute(
        'aria-expanded',
        String(card.dataset.levelOpen === slug),
      ),
    );
    parts.forEach((part) => {
      part.hidden = part.dataset.explorerPanel !== slug;
    });
    window.dispatchEvent(new Event('rag:sections'));
  }
  function write(slug: string) {
    const url = new URL(location.href);
    if (slug) url.searchParams.set('level', slug);
    else url.searchParams.delete('level');
    history.replaceState(history.state, '', url);
  }

  // Where an element is on screen. Panels run on for pages, so stop just past the fold.
  function snapshot(element: HTMLElement) {
    const { left, width, ...box } = element.getBoundingClientRect().toJSON();
    const top = Math.max(box.top, -40),
      bottom = Math.min(box.bottom, innerHeight + 40);
    const { backgroundColor, borderRadius } = getComputedStyle(element);
    return {
      left,
      top,
      width,
      height: Math.max(0, bottom - top),
      backgroundColor,
      borderRadius,
    };
  }
  type Snapshot = ReturnType<typeof snapshot>;
  // Grows an empty shell between two boxes while the real element fades in over it.
  function morph(
    from: Snapshot,
    element: HTMLElement,
    duration: number,
    oldContent?: HTMLElement,
  ) {
    const origin = root.getBoundingClientRect();
    const frame = (box: Snapshot) => ({
      left: `${box.left - origin.left}px`,
      top: `${box.top - origin.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      backgroundColor: box.backgroundColor,
      borderRadius: box.borderRadius,
    });
    const shell = document.createElement('div');
    shell.className = 'expand-shell';
    shell.setAttribute('aria-hidden', 'true');
    // The panel's shell passes over the cards that shrink beside it.
    if (parts.includes(element)) shell.style.zIndex = '7';
    if (oldContent) {
      shell.append(oldContent);
      play(oldContent, [{ opacity: 1 }, { opacity: 0 }], 160, {
        fill: 'forwards',
      });
    }
    shells.add(shell);
    root.append(shell);
    play(
      element,
      [{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }],
      duration,
      { easing: 'linear' },
    );
    return play(shell, [frame(from), frame(snapshot(element))], duration, {
      fill: 'forwards',
    });
  }

  async function mount(own: number) {
    const pipeline = root.querySelector<HTMLElement>(
      fixed ? '[data-pipeline]' : `#${current()}-panel [data-pipeline]`,
    )!;
    try {
      const { mountPipeline } = await import('./pipeline');
      if (own !== version) return;
      const cleanup = await mountPipeline(pipeline);
      if (own === version) dispose = cleanup;
      else cleanup();
    } catch {
      /* The ordered stage cards remain usable if motion cannot load. */
    }
  }
  // Mounts behind hidden stages, then fades them in where they will stay.
  async function mountAndReveal(
    own: number,
    panel: HTMLElement,
    ready: Promise<boolean>,
  ) {
    if ((await ready) && own === version) await mount(own);
    if (own !== version) return;
    root.classList.remove('is-mounting');
    panel
      .querySelectorAll(':scope > :not(.pipeline-panel-head)')
      .forEach((part) => play(part, [{ opacity: 0 }, { opacity: 1 }], FADE_MS));
  }

  async function open(slug: string) {
    const own = begin();
    const panel = panelOf(slug),
      previous = current(),
      moving = animated();
    stopScrolling();
    const boxes = cards.map((card) => {
      const content = document.createElement('div');
      const { width, height } = card.getBoundingClientRect();
      content.className = card.className;
      content.style.cssText = `width:${width}px;height:${height}px;border-color:transparent;background:none;transition:none;transform:none`;
      content.append(...[...card.children].map((el) => el.cloneNode(true)));
      return { card, content, box: snapshot(card) };
    });
    show(slug);
    write(slug);
    panel.querySelector('h2')!.focus({ preventScroll: true });
    if (!moving) {
      panel.scrollIntoView({ block: 'start', behavior: 'instant' });
      await mount(own);
      return;
    }
    const ready = motionReady();
    root.classList.add('is-mounting');
    if (previous) {
      // The stages above the fold are gone, so stay at the top of the panel.
      const { scrollPaddingTop } = getComputedStyle(document.documentElement);
      if (panel.getBoundingClientRect().top < parseFloat(scrollPaddingTop))
        panel.scrollIntoView({ behavior: 'instant' });
      play(
        panel.querySelector('.pipeline-panel-head')!,
        [{ opacity: 0 }, { opacity: 1 }],
        FADE_MS,
      );
      cards.forEach((card) =>
        play(card, [{ opacity: 0 }, { opacity: 1 }], FADE_MS),
      );
    }
    const resting = scrollY;
    if (!previous) {
      const moves = boxes.map(({ card, box, content }) =>
        morph(
          box,
          card.dataset.levelOpen === slug ? panel : card,
          OPEN_MS,
          content,
        ),
      );
      await Promise.all(moves);
      if (own !== version) return;
      // GSAP pins inside the panel, so nothing temporary may be left on it.
      shells.forEach((shell) => shell.remove());
      shells.clear();
      animations = [];
    }
    await mountAndReveal(own, panel, ready);
    // Someone who has already scrolled is reading; leave them there.
    if (own !== version || scrollY !== resting) return;
    panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  async function close() {
    const slug = current();
    const card = cardOf(slug),
      moving = animated();
    const from = snapshot(panelOf(slug));
    const own = begin();
    stopScrolling();
    show('');
    write('');
    // The page just became much shorter: land on the cards in the same step.
    const top = card.getBoundingClientRect().top;
    if (top < 130 || top > innerHeight - 130)
      scrollBy({ top: top - 130, behavior: 'instant' });
    card.focus({ preventScroll: true });
    if (!moving) return;
    cards.forEach((other) => {
      if (other !== card)
        play(other, [{ opacity: 0 }, { opacity: 1 }], CLOSE_MS);
    });
    await morph(from, card, CLOSE_MS);
    if (own === version) begin();
  }

  // Loads, history and layout changes: no motion, and the scroll position is left alone.
  function restore() {
    const asked = new URL(location.href).searchParams.get('level') || '';
    const own = begin();
    if (!fixed)
      show(cards.some((c) => c.dataset.levelOpen === asked) ? asked : '');
    if (current()) mount(own);
  }
  const remount = () => {
    const own = begin();
    if (current() && !root.closest('[hidden],[data-view-leaving]')) mount(own);
  };
  const click = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    const card = target.closest<HTMLElement>('[data-level-open]');
    if (card) open(card.dataset.levelOpen!);
    else if (target.closest('[data-pipeline-close]') && current()) close();
  };
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented && current()) close();
  };
  let width = innerWidth,
    height = innerHeight,
    resizeTimer = 0;
  const resize = () => {
    // Ignore mobile browser chrome changes; rebuild for layout and orientation changes.
    if (width === innerWidth && Math.abs(height - innerHeight) < 120) return;
    width = innerWidth;
    height = innerHeight;
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(remount, 150);
  };
  window.addEventListener('resize', resize, { passive: true });
  if (!fixed) {
    root.addEventListener('click', click);
    document.addEventListener('keydown', key);
    window.addEventListener('popstate', restore);
  }
  window.addEventListener('rag:level-view', remount);
  media.addEventListener('change', remount);
  if (fixed) remount();
  else restore();
  return () => {
    begin();
    clearTimeout(resizeTimer);
    window.removeEventListener('resize', resize);
    root.removeEventListener('click', click);
    document.removeEventListener('keydown', key);
    window.removeEventListener('popstate', restore);
    window.removeEventListener('rag:level-view', remount);
    media.removeEventListener('change', remount);
  };
}
