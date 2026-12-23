// How far down the site header reaches.
const HEADER_BOTTOM = 92,
  OPEN_MS = 600,
  CLOSE_MS = 480,
  FADE_MS = 200,
  // How long a click waits for the stages, so they can be part of the movement.
  QUICK_MS = 120,
  // Past this, the plain stage list is shown without the pinned scroll.
  LOAD_LIMIT_MS = 1500;

const wait = (ms: number) =>
  new Promise<false>((done) => setTimeout(done, ms, false));
const motionReady = () =>
  Promise.race([
    import('./pipeline').then(({ loadMotion }) =>
      Promise.all([loadMotion(), document.fonts.ready]),
    ),
    wait(LOAD_LIMIT_MS),
  ]).then(Boolean, () => false);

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
  const page = document.documentElement;
  let version = 0,
    // The latest choice, which the page may not show yet.
    wanted = '',
    dispose: (() => void) | undefined,
    transition: ViewTransition | undefined;
  // The open level lives in the markup, where the inline script can set it before paint.
  const current = () => fixed || root.dataset.open || '';

  // Every action starts here: whatever was running stops and leaves nothing behind.
  function begin() {
    version++;
    transition?.skipTransition();
    transition = undefined;
    page.classList.remove('is-expanding');
    [...cards, ...parts].forEach((element) => name(element, ''));
    return version;
  }
  // Stops the pinned scroll. The page gets shorter, so follow it with the new layout.
  function release() {
    dispose?.();
    dispose = undefined;
    root.classList.remove('is-mounting');
  }
  const name = (element: HTMLElement, value: string) =>
    element.style.setProperty('view-transition-name', value);

  // Applies the final layout at once; motion only ever plays on pictures of it.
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
  function snapshot(element: HTMLElement, highest = -Infinity) {
    const box = element.getBoundingClientRect();
    const top = Math.max(box.top, highest),
      bottom = Math.min(box.bottom, innerHeight + 40);
    const { backgroundColor, borderRadius } = getComputedStyle(element);
    return {
      transform: `translate(${box.left}px, ${top}px)`,
      width: `${box.width}px`,
      height: `${Math.max(0, bottom - top)}px`,
      backgroundColor,
      borderRadius,
    };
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
  // Puts the page where it will stay: at the panel, or back at the card.
  function settle(slug: string, card: HTMLElement) {
    show(slug);
    write(slug);
    if (slug) {
      const panel = panelOf(slug);
      panel.querySelector('h2')!.focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'start', behavior: 'instant' });
      return;
    }
    const { top } = card.getBoundingClientRect();
    if (top < 130 || top > innerHeight - 130)
      scrollBy({ top: top - 130, behavior: 'instant' });
    card.focus({ preventScroll: true });
  }

  // Opens a level, switches to it, or closes with ''. The browser holds a picture of
  // the old page while the new one is laid out, pinned and scrolled, then moves
  // between the two, so nothing real is ever resized, transformed or half ready.
  async function go(slug: string) {
    const card = cardOf(slug || wanted),
      own = begin();
    wanted = slug;
    if (!animated() || !document.startViewTransition) {
      release();
      settle(slug, card);
      if (slug) await mount(own);
      return;
    }
    const ready = slug ? motionReady() : Promise.resolve(true);
    const quick = await Promise.race([ready, wait(QUICK_MS)]);
    if (own !== version) return;
    const previous = current();
    if (previous === slug) {
      // Changed back before anything else was shown.
      if (!slug) card.focus({ preventScroll: true });
      else if (!dispose) await reveal(own, panelOf(slug), ready);
      return;
    }
    const from = previous ? panelOf(previous) : card,
      to = slug ? panelOf(slug) : card,
      duration = slug ? OPEN_MS : CLOSE_MS;
    cards.forEach((other) => name(other, `card-${other.dataset.levelOpen}`));
    // An open panel is too tall to picture whole, so it stays in the page's picture.
    if (!previous) name(card, 'pipeline');
    page.classList.add('is-expanding');
    // Each moving box by name, measured before and after the change.
    const measure = () =>
      new Map(
        [...cards, ...parts]
          .filter((el) => el.style.viewTransitionName && el.offsetWidth)
          .map((el) => [el.style.viewTransitionName, snapshot(el)] as const),
      );
    let start: ReturnType<typeof measure>;
    const moving = document.startViewTransition(async () => {
      if (own !== version) return;
      start = measure();
      if (previous)
        start.set('pipeline', {
          ...snapshot(from, HEADER_BOTTOM),
          backgroundColor: 'transparent',
        });
      const before = scrollY;
      release();
      name(card, `card-${card.dataset.levelOpen}`);
      name(to, 'pipeline');
      settle(slug, card);
      if (slug && quick) await mount(own);
      else if (slug) root.classList.add('is-mounting');
      if (own !== version) return;
      // The rest of the page slides by as far as it scrolled. From deep inside a panel
      // there is nothing in common to slide, so it only fades.
      const moved = scrollY - before,
        shift = Math.abs(moved) < innerHeight ? moved : 0;
      page.style.setProperty('--expand-shift', `${shift}px`);
      page.style.setProperty('--expand-ms', `${duration}ms`);
    });
    transition = moving;
    try {
      await moving.ready;
      // The browser would grow the box to the panel's full length, pages below the fold.
      const easing = getComputedStyle(page)
        .getPropertyValue('--ease-expand')
        .trim();
      measure().forEach((frame, box) => {
        if (start.has(box))
          page.animate(
            [
              start.get(box)!,
              // Solid early, so the page behind never shows through.
              { backgroundColor: frame.backgroundColor, offset: 0.25 },
              frame,
            ],
            {
              duration,
              easing,
              pseudoElement: `::view-transition-group(${box})`,
            },
          );
      });
    } catch {
      /* Skipped by a newer action or by the browser; the layout is still right. */
    }
    await moving.finished.catch(() => {});
    if (own !== version) return;
    begin();
    if (slug && !quick) await reveal(version, panelOf(slug), ready);
  }
  // Stages that loaded too late for the movement fade in where they will stay.
  async function reveal(
    own: number,
    panel: HTMLElement,
    ready: Promise<boolean>,
  ) {
    if ((await ready) && own === version) await mount(own);
    if (own !== version) return;
    root.classList.remove('is-mounting');
    panel
      .querySelectorAll(':scope > :not(.pipeline-panel-head)')
      .forEach((part) =>
        part.animate([{ opacity: 0 }, { opacity: 1 }], FADE_MS),
      );
  }

  // Loads, history and layout changes: no motion, and the scroll position is left alone.
  function restore() {
    const asked = new URL(location.href).searchParams.get('level') || '';
    const own = begin();
    release();
    if (!fixed) {
      wanted = cards.some((c) => c.dataset.levelOpen === asked) ? asked : '';
      show(wanted);
    }
    if (current()) mount(own);
  }
  const remount = () => {
    const own = begin();
    release();
    // A click that was still waiting is carried out now, without motion.
    if (!fixed && wanted !== current())
      settle(wanted, cardOf(wanted || current()));
    if (current() && !root.closest('[hidden],[data-view-leaving]')) mount(own);
  };
  const click = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    const card = target.closest<HTMLElement>('[data-level-open]');
    if (card) go(card.dataset.levelOpen!);
    else if (target.closest('[data-pipeline-close]') && wanted) go('');
  };
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented && wanted) go('');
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
  // Fetched ahead, so the first click has nothing to wait for.
  if (media.matches) motionReady();
  return () => {
    begin();
    release();
    clearTimeout(resizeTimer);
    window.removeEventListener('resize', resize);
    root.removeEventListener('click', click);
    document.removeEventListener('keydown', key);
    window.removeEventListener('popstate', restore);
    window.removeEventListener('rag:level-view', remount);
    media.removeEventListener('change', remount);
  };
}
