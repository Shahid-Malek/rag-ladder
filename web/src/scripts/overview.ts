import { COUNT_MS, countAt, finishCountUp, isCounted } from '@/lib/countup';
import { observeVisibility } from '@/lib/visibility';

// One clock drives both sides of the hero: the headline changes on odd beats,
// the panel on even ones. Each turns over every two beats, one beat apart.
const BEAT = 2500;
const FADE = 240;
const STAGGER = 60;

export function mountOverview() {
  const root = document.querySelector<HTMLElement>('#hero');
  if (!root) return () => {};
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  const listeners = new AbortController();
  const { signal } = listeners;
  let visible = false,
    beat = 0,
    timer: ReturnType<typeof setInterval> | undefined;

  const headline = root.querySelector<HTMLElement>('[data-headline]')!,
    focusTarget = root.querySelector<HTMLElement>('[data-headline-pause]')!;
  const words = ['Three ways', 'Naive', 'Intermediate', 'Advanced'];
  let word = 0,
    headlineHovered = false,
    headlineFocused = false;
  const nextHeadline = () => {
    if (headlineHovered || headlineFocused || !visible || reduced.matches)
      return;
    word = (word + 1) % words.length;
    headline.textContent = words[word];
    headline.animate(
      [
        { opacity: 0.15, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 350, easing: 'ease-out' },
    );
  };
  headline.addEventListener('mouseenter', () => (headlineHovered = true), {
    signal,
  });
  headline.addEventListener('mouseleave', () => (headlineHovered = false), {
    signal,
  });
  focusTarget.addEventListener('focus', () => (headlineFocused = true), {
    signal,
  });
  focusTarget.addEventListener('blur', () => (headlineFocused = false), {
    signal,
  });

  const panel = root.querySelector<HTMLElement>('.hero-stat-panel')!,
    controls = panel.querySelector<HTMLElement>('.hero-controls')!,
    dots = [
      ...controls.querySelectorAll<HTMLElement>('[data-show-comparison]'),
    ],
    status = panel.querySelector<HTMLElement>('[role="status"]')!,
    // The heading and its summary, then the numbers from left to right.
    stacks = [...panel.querySelectorAll<HTMLElement>('.comparison-stack')],
    counters = [...panel.querySelectorAll<HTMLElement>('[data-countup]')],
    numbers = [...panel.querySelectorAll<HTMLElement>('[data-number]')];
  const easing = getComputedStyle(document.documentElement)
    .getPropertyValue('--ease-smooth')
    .trim();
  let shown = 0,
    frame = 0,
    stopped = false,
    running = false,
    // Touch browsers can leave :hover set where the last tap was.
    hovered = matchMedia('(hover:hover)').matches && panel.matches(':hover'),
    focused = !!panel.querySelector(':focus-visible');

  // Counts the numbers of one comparison up from zero as they fade in. Every
  // other number goes straight to its real value, so none is left part-way.
  const count = (index: number) => {
    cancelAnimationFrame(frame);
    numbers.forEach((item) => (item.textContent = item.dataset.number!));
    if (reduced.matches) return;
    const current = numbers.filter((item) =>
      item.closest(`[data-comparison="${index}"]`),
    );
    const start = performance.now();
    const tick = (now: number) => {
      let counting = false;
      current.forEach((item, position) => {
        const text = item.dataset.number!;
        const elapsed = now - start - FADE - position * STAGGER;
        const progress = Math.max(0, elapsed / COUNT_MS);
        if (progress < 1) counting = true;
        item.textContent =
          progress < 1
            ? countAt(Number(text), progress, text.split('.')[1].length)
            : text;
      });
      if (counting) frame = requestAnimationFrame(tick);
    };
    tick(start);
  };

  const show = (index: number) => {
    if (index === shown) return;
    // Stops the page-load count-up from writing to these numbers again.
    counters.forEach(finishCountUp);
    count(index);
    stacks.forEach((stack, position) => {
      const items = [...stack.children] as HTMLElement[];
      items.forEach((item) =>
        item.getAnimations().forEach((animation) => animation.cancel()),
      );
      items[shown].setAttribute('aria-hidden', 'true');
      items[index].removeAttribute('aria-hidden');
      if (reduced.matches) return;
      const delay = Math.max(0, position - 2) * STAGGER;
      const fade = (item: HTMLElement, frames: Keyframe[], wait: number) =>
        item.animate(frames, {
          duration: FADE,
          delay: wait,
          easing,
          fill: 'backwards',
        });
      fade(
        items[shown],
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(-8px)' },
        ],
        delay,
      );
      fade(
        items[index],
        [
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'none' },
        ],
        delay + FADE,
      );
    });
    shown = index;
    dots.forEach((dot, position) =>
      dot.setAttribute('aria-pressed', String(position === index)),
    );
  };

  const restart = () => {
    clearInterval(timer);
    beat = 0;
    timer = setInterval(() => {
      if (++beat % 2) nextHeadline();
      else if (running) show((shown + 1) % dots.length);
    }, BEAT);
  };
  // Starting the clock again gives the comparison on show a full turn.
  const update = () => {
    const run =
      visible &&
      !stopped &&
      !hovered &&
      !focused &&
      !reduced.matches &&
      counters.every(isCounted);
    if (run && !running) restart();
    running = run;
  };
  dots.forEach((dot, index) =>
    dot.addEventListener(
      'click',
      () => {
        show(index);
        status.textContent = dot.dataset.announce!;
        // Choosing one means staying on it.
        stopped = true;
        update();
      },
      { signal },
    ),
  );
  const pauseOn = (type: string, change: (event: Event) => void) =>
    panel.addEventListener(
      type,
      (event) => {
        change(event);
        update();
      },
      { signal },
    );
  pauseOn('pointerenter', () => (hovered = true));
  pauseOn('pointerleave', () => (hovered = false));
  // A mouse click also focuses a button; only keyboard focus pauses.
  pauseOn(
    'focusin',
    (event) =>
      (focused = (event.target as HTMLElement).matches(':focus-visible')),
  );
  pauseOn('focusout', () => (focused = false));
  pauseOn('countup-done', () => {});
  reduced.addEventListener('change', update, { signal });

  restart();
  const stop = observeVisibility(root, (value) => {
    visible = value;
    update();
  });
  controls.dataset.ready = '';
  return () => {
    clearInterval(timer);
    cancelAnimationFrame(frame);
    stop();
    listeners.abort();
  };
}
