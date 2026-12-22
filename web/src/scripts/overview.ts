import { finishCountUp, isCounted } from '@/lib/countup';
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
    toggle = controls.querySelector<HTMLElement>('[data-rotation]')!,
    status = panel.querySelector<HTMLElement>('[role="status"]')!,
    // The heading first, then the three numbers from left to right.
    stacks = [...panel.querySelectorAll<HTMLElement>('.comparison-stack')],
    counters = [...panel.querySelectorAll<HTMLElement>('[data-countup]')];
  const easing = getComputedStyle(document.documentElement)
    .getPropertyValue('--ease-smooth')
    .trim();
  let shown = 0,
    stopped = false,
    running = false,
    // Touch browsers can leave :hover set where the last tap was.
    hovered = matchMedia('(hover:hover)').matches && panel.matches(':hover'),
    focused = !!panel.querySelector(':focus-visible');

  const show = (index: number) => {
    if (index === shown) return;
    // A number that is still counting must not change while it fades.
    counters.forEach(finishCountUp);
    stacks.forEach((stack, position) => {
      const items = [...stack.children] as HTMLElement[];
      items.forEach((item) =>
        item.getAnimations().forEach((animation) => animation.cancel()),
      );
      items[shown].setAttribute('aria-hidden', 'true');
      items[index].removeAttribute('aria-hidden');
      if (reduced.matches) return;
      const delay = Math.max(0, position - 1) * STAGGER;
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
  const setStopped = (value: boolean) => {
    stopped = value;
    controls.toggleAttribute('data-stopped', value);
    if (!value) status.textContent = '';
    toggle.setAttribute(
      'aria-label',
      value ? 'Play rotation' : 'Pause rotation',
    );
    update();
  };

  dots.forEach((dot, index) =>
    dot.addEventListener(
      'click',
      () => {
        show(index);
        status.textContent = dot.dataset.announce!;
        setStopped(true);
      },
      { signal },
    ),
  );
  toggle.addEventListener('click', () => setStopped(!stopped), { signal });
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
    stop();
    listeners.abort();
  };
}
