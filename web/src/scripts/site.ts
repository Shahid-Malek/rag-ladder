import { mountSections } from './sections';
import './header';
import { observeVisibility } from '@/lib/visibility';
import { COUNT_MS, countAt, finishCountUp, isCounted } from '@/lib/countup';
import { mountPipelineExplorer } from './explorer';
import { mountSlidingToggle } from '@/lib/controls';
let cleanup: (() => void)[] = [];
function init() {
  cleanup.splice(0).forEach((fn) => fn());
  [...document.querySelectorAll<HTMLElement>('[data-sliding-toggle]')]
    .filter((root) => !root.closest('.site-header'))
    .forEach((root) => cleanup.push(mountSlidingToggle(root)));
  document
    .querySelectorAll<HTMLElement>('[data-pipeline-explorer]')
    .forEach((root) => cleanup.push(mountPipelineExplorer(root)));
}
document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', () => {
  cleanup.splice(0).forEach((fn) => fn());
});

function mountLevelPage() {
  const root = document.querySelector<HTMLElement>('[data-level-page]');
  if (!root) return;
  const links = [
      ...root.querySelectorAll<HTMLAnchorElement>('[data-view-link]'),
    ],
    panels = [...root.querySelectorAll<HTMLElement>('[data-view-panel]')];
  let version = 0,
    initialized = false;
  const asking = () => new URL(location.href).searchParams.get('view');
  // Nothing is highlighted until the reader, or a link, picks a view.
  const mark = () =>
    links.forEach((link) => {
      if (link.dataset.viewLink === asking())
        link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  const show = () => {
    const asked = asking(),
      view = panels.some((panel) => panel.dataset.viewPanel === asked)
        ? asked!
        : root.dataset.defaultView!,
      // The incoming view slides from the side its card is on.
      offset = links[0].dataset.viewLink === view ? -18 : 18;
    root.dataset.levelView = view;
    const pending = ++version;
    mark();
    const holder = root.querySelector<HTMLElement>('.level-panels')!,
      before = holder.getBoundingClientRect().height;
    holder.style.minHeight = `${Math.min(before, innerHeight)}px`;
    const previous = panels.find(
      (panel) => !panel.hidden && !panel.hasAttribute('data-view-leaving'),
    );
    const reduced =
      !initialized ||
      document.hidden ||
      matchMedia('(prefers-reduced-motion:reduce)').matches;
    initialized = true;
    panels.forEach((panel) => {
      panel.getAnimations().forEach((animation) => animation.cancel());
      panel.removeAttribute('data-view-leaving');
      panel.style.removeProperty('position');
      panel.style.removeProperty('inset');
      panel.style.removeProperty('width');
      panel.inert = false;
      panel.hidden = panel.dataset.viewPanel !== view;
      if (!panel.hidden && !reduced)
        panel.animate(
          [
            { opacity: 0, transform: `translateX(${offset}px)` },
            { opacity: 1, transform: 'translateX(0)' },
          ],
          { duration: 300, easing: 'ease-out' },
        );
    });
    if (previous && previous.dataset.viewPanel !== view && !reduced) {
      previous.hidden = false;
      previous.inert = true;
      previous.dataset.viewLeaving = '';
      Object.assign(previous.style, {
        position: 'absolute',
        inset: '0 0 auto',
        width: '100%',
      });
      previous
        .animate(
          [
            { opacity: 1, transform: 'translateX(0)' },
            { opacity: 0, transform: `translateX(${-offset}px)` },
          ],
          { duration: 300, easing: 'ease-out' },
        )
        .finished.then(() => {
          if (pending !== version) return;
          previous.hidden = true;
          previous.inert = false;
          previous.removeAttribute('style');
          previous.removeAttribute('data-view-leaving');
        })
        .catch(() => {});
    }
    document.title = `${root.dataset.levelName} · ${view === 'how-it-works' ? 'How it works' : root.dataset.levelName === 'Advanced' ? 'Run locally' : 'Try it'} · RAG-Ladder`;
    window.dispatchEvent(new Event('rag:level-view'));
  };
  // Brings a view's content up to just below the site header.
  const seek = (view: string) => {
    const panel = panels.find((panel) => panel.dataset.viewPanel === view)!,
      smooth = matchMedia('(prefers-reduced-motion:no-preference)').matches,
      own = version,
      resting = scrollY,
      asked = performance.now();
    const start = () => {
      // Someone who has already scrolled is reading; leave them there.
      if (own !== version || scrollY !== resting) return;
      // Pinning the stages would cut a smooth scroll short, so let it finish first.
      if (
        smooth &&
        panel.querySelector('[data-pipeline]:not(.pipeline-enhanced)') &&
        performance.now() - asked < 500
      )
        requestAnimationFrame(start);
      else
        panel
          .querySelector('.section-content')!
          .scrollIntoView({ behavior: smooth ? 'smooth' : 'instant' });
    };
    start();
  };
  const handlers = links.map((link) => {
    const handler = (event: MouseEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      )
        return;
      event.preventDefault();
      const changed = root.dataset.levelView !== link.dataset.viewLink;
      history.replaceState(history.state, '', link.href);
      if (changed) show();
      else mark();
      // A link inside the view it replaces is hidden now, so its card takes the focus.
      if (link.closest('[data-view-panel]'))
        links
          .find((card) => card.dataset.viewLink === link.dataset.viewLink)!
          .focus({ preventScroll: true });
      seek(link.dataset.viewLink!);
    };
    link.addEventListener('click', handler);
    return () => link.removeEventListener('click', handler);
  });
  window.addEventListener('popstate', show);
  show();
  cleanup.push(() => {
    version++;
    handlers.forEach((fn) => fn());
    window.removeEventListener('popstate', show);
  });
}
document.addEventListener('astro:page-load', mountLevelPage);

function mountMetrics() {
  const seen = new WeakSet<Element>(),
    startedKeys = new Set<string>(),
    disposers: (() => void)[] = [];
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  function add(element: HTMLElement) {
    if (seen.has(element)) return;
    seen.add(element);
    const target = Number(element.dataset.countup);
    if (!Number.isFinite(target)) return;
    let frame = 0,
      last = 0,
      elapsed = 0,
      started = false;
    const tick = (now: number) => {
      frame = 0;
      if (isCounted(element)) return;
      elapsed += last ? now - last : 0;
      last = now;
      const progress = Math.min(1, elapsed / COUNT_MS);
      element.textContent = countAt(target, progress);
      if (progress < 1 && !reduced.matches) frame = requestAnimationFrame(tick);
      else finishCountUp(element);
    };
    const stop = observeVisibility(element, (visible, entry) => {
      if (isCounted(element)) return;
      if (!visible) {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
        return;
      }
      if ((entry?.intersectionRatio || 0) < 0.2) return;
      if (!started) {
        const key = element.dataset.countupKey;
        if (reduced.matches || (key && startedKeys.has(key))) {
          finishCountUp(element);
          return;
        }
        if (key) startedKeys.add(key);
        started = true;
      }
      if (!frame) frame = requestAnimationFrame(tick);
    });
    disposers.push(() => {
      stop();
      cancelAnimationFrame(frame);
    });
  }
  const scan = (root: ParentNode) =>
    root.querySelectorAll<HTMLElement>('[data-countup]').forEach(add);
  scan(document);
  const mutations = new MutationObserver((entries) =>
    entries.forEach((entry) =>
      entry.addedNodes.forEach((node) => {
        if (node instanceof HTMLElement) {
          if (node.matches('[data-countup]')) add(node);
          scan(node);
        }
      }),
    ),
  );
  mutations.observe(document.body, { childList: true, subtree: true });
  document
    .querySelectorAll<HTMLElement>('[data-visibility]')
    .forEach((element) => {
      let revealed = false;
      disposers.push(
        observeVisibility(element, (visible) => {
          element.dataset.inView = String(visible);
          if (visible && !revealed && !reduced.matches) {
            revealed = true;
            element.animate(
              [
                { transform: 'translateY(24px)' },
                { transform: 'translateY(0)' },
              ],
              { duration: 650, easing: 'ease-out' },
            );
          }
        }),
      );
    });
  cleanup.push(() => {
    mutations.disconnect();
    disposers.forEach((fn) => fn());
  });
}
function mountPointerCards() {
  const eligible = matchMedia(
    '(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)',
  );
  const visible = new WeakSet<Element>(),
    stops: (() => void)[] = [];
  document.querySelectorAll<HTMLElement>('[data-reactive]').forEach((card) =>
    stops.push(
      observeVisibility(card, (on) => {
        if (on) visible.add(card);
        else visible.delete(card);
      }),
    ),
  );
  let frame = 0,
    pointer: PointerEvent | null = null;
  const paint = () => {
    frame = 0;
    const event = pointer;
    if (!event || !eligible.matches || document.hidden) return;
    const card = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-reactive]',
    );
    if (!card || !visible.has(card)) return;
    const rect = card.getBoundingClientRect(),
      x = event.clientX - rect.left,
      y = event.clientY - rect.top;
    card.style.setProperty('--tilt-x', `${-(y / rect.height - 0.5) * 12}deg`);
    card.style.setProperty('--tilt-y', `${(x / rect.width - 0.5) * 12}deg`);
    card.style.setProperty('--spot-x', `${x}px`);
    card.style.setProperty('--spot-y', `${y}px`);
  };
  const move = (event: PointerEvent) => {
    const card = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-reactive]',
    );
    if (!card || !visible.has(card)) return;
    pointer = event;
    if (!frame && eligible.matches && !document.hidden)
      frame = requestAnimationFrame(paint);
  };
  const out = (event: PointerEvent) => {
    const card = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-reactive]',
    );
    if (card && !card.contains(event.relatedTarget as Node)) {
      pointer = null;
      card.style.removeProperty('--tilt-x');
      card.style.removeProperty('--tilt-y');
    }
  };
  document.addEventListener('pointermove', move, { passive: true });
  document.addEventListener('pointerout', out, { passive: true });
  cleanup.push(() => {
    cancelAnimationFrame(frame);
    stops.forEach((fn) => fn());
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerout', out);
  });
}
document.addEventListener('astro:page-load', () => {
  let stopSections = mountSections();
  const refreshSections = () => {
    stopSections();
    stopSections = mountSections();
  };
  window.addEventListener('rag:sections', refreshSections);
  window.addEventListener('rag:level-view', refreshSections);
  cleanup.push(() => {
    stopSections();
    window.removeEventListener('rag:sections', refreshSections);
    window.removeEventListener('rag:level-view', refreshSections);
  });
  mountMetrics();
  mountPointerCards();
  if (document.querySelector('#hero')) {
    let alive = true;
    import('./overview')
      .then(({ mountOverview }) => {
        if (!alive) return;
        const dispose = mountOverview();
        if (alive) cleanup.push(dispose);
        else dispose();
      })
      .catch(() => {});
    cleanup.push(() => {
      alive = false;
    });
  }
});
