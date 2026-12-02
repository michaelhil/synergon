// The homepage: a story carousel (photo -> model -> person -> room -> assessment -> agent -> wiki) and the
// Workspaces › Projects › Scenes selector. No three.js: the homepage loads only this small script and the pictures.
import { h, link } from './dom.ts';
import { sceneURL } from './room-paths.ts';
import { hierarchy, lastPlace, openDemo } from './hierarchy.ts';
import { prefetchDemo } from './home-prefetch.ts';
import { clothingCredit } from './room-credits.ts';

interface Slide { step: string; title: string; text: string; image: string; alt: string; link?: { text: string; href: string } }
const SLIDES: Slide[] = [
  { step: '1 · Photos', title: 'Start from photos of the real workplace',
    text: 'Phone photos with a ruler in view and a few measured spans are enough to begin.',
    image: '/home/1-photos.jpg', alt: 'Three photos of an operator desk, one with a metre rule on the desktop and one with measured spans on the canopy. Screens are masked.' },
  { step: '2 · Model', title: 'A measured model, part by part',
    text: 'Every part is named and every size records how it is known. Seen from the photo’s spot, model and photo agree.',
    image: '/home/2-model.jpg', alt: 'A photo of the desk beside the 3D model rendered from the same camera position.' },
  { step: '3 · Person', title: 'Adjust it like the real one, with a person in it',
    text: 'Seat, monitor, joysticks and pedals move within their ranges; a sized operator sits in the seat and follows.',
    image: '/home/3-station.jpg', alt: 'An operator station in the 3D viewer with a seated operator holding the joysticks.' },
  { step: '4 · Room', title: 'Arrange the room',
    text: 'Give the room its shape, then place stations, desks, displays and people in it, in 2D or 3D.',
    image: '/home/4-scene.jpg', alt: 'A control room in 3D: eight walls, a video wall at the head of the room, a supervisor desk in the middle, two operator desks, two operator stations and seven people, three of them seated at the desks.' },
  { step: '5 · Assessment', title: 'Measure and assess',
    text: 'Check viewing distances and clearances against cited guidelines, with an honest status for every finding.',
    image: '/home/5-assessment.jpg', alt: 'The floor plan with a viewing distance drawn at one station and the assessment findings beside it.' },
  { step: '6 · AI control', title: 'Direct it with an AI agent',
    text: 'Ask an agent such as Claude to move, adjust, measure or assess. It uses the same commands as the buttons; every change shows live and can be undone.',
    image: '/home/6-agent.jpg', alt: 'The 3D viewer with an operator station and the Activity list showing three adjustments made by an agent.',
    link: { text: 'How to work with an agent', href: '/wiki/80-reference/agent-how-to.html' } },
  { step: '7 · Wiki', title: 'Every step documented',
    text: 'The wiki records the method, the decisions, the measurements and how accurate they are, and what is still uncertain.',
    image: '/home/7-wiki.jpg', alt: 'The Synergon wiki: an index of all pages grouped in sections such as overview, decisions, method and results.',
    link: { text: 'Open the wiki', href: '/wiki/' } },
];
const INTERVAL = 6000;

function carousel(host: HTMLElement) {
  let index = 0, timer = 0, stopped = matchMedia('(prefers-reduced-motion: reduce)').matches, held = false;
  const slides = SLIDES.map((s, i) => {
    // an AVIF at the same size (a third of the bytes), the JPEG where the browser does not know the format; both get their
    // address in `picture` below
    const img = h('img'); img.alt = s.alt; img.width = 1440; img.height = 900; img.decoding = 'async';
    const avif = h('source'); avif.type = 'image/avif';
    const text = h('span', 'home-text', s.text);
    if (s.link) text.append(' ', link(s.link.text + '\u00a0→', s.link.href));
    const slide = h('figure', 'home-slide', h('picture', null, avif, img), h('figcaption', null, h('span', 'home-step', s.step), h('strong', null, s.title), text));
    slide.setAttribute('role', 'group'); slide.setAttribute('aria-roledescription', 'slide');
    slide.setAttribute('aria-label', `${i + 1} of ${SLIDES.length}: ${s.title}`);
    return slide;
  });
  const viewport = h('div', 'home-viewport', ...slides);
  const control = (label: string, text: string, run: () => void) => {
    const b = h('button', 'home-control', text); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label;
    b.onclick = () => { stopped = true; run(); }; return b;
  };
  const toggle = h('button', 'home-control home-toggle'); toggle.type = 'button';
  toggle.onclick = () => { stopped = !stopped; held = false; show(index); };
  const dots = SLIDES.map((s, i) => {
    const d = h('button', 'home-dot', h('span', null, s.step.replace(/^\d+ · /, ''))); d.type = 'button';
    d.setAttribute('aria-label', `Show ${s.step}: ${s.title}`); d.onclick = () => { stopped = true; show(i); };
    return d;
  });
  const controls = h('div', 'home-controls', toggle, control('Previous slide', '‹', () => show(index - 1)), h('div', 'home-dots', ...dots),
    control('Next slide', '›', () => show(index + 1)));
  host.append(viewport, controls);
  host.setAttribute('aria-roledescription', 'carousel');
  /** Load a slide's picture, then the next one's: loading=lazy loaded all seven at once (970 KB), as the slides lie on each other. */
  function picture(i: number, andNext = true) {
    const img = slides[i]!.querySelector('img')!, then = () => { if (andNext && img.naturalWidth) picture((i + 1) % SLIDES.length, false); };
    if (!img.hasAttribute('src')) {
      img.previousElementSibling!.setAttribute('srcset', SLIDES[i]!.image.replace('.jpg', '.avif')); img.src = SLIDES[i]!.image;
      img.addEventListener('load', then, { once: true });
    } else if (img.complete) then(); else img.addEventListener('load', then, { once: true });
  }
  function show(next: number) {
    index = (next + SLIDES.length) % SLIDES.length; picture(index);
    slides.forEach((s, i) => { const on = i === index; s.classList.toggle('on', on); s.inert = !on; s.setAttribute('aria-hidden', String(!on)); });
    dots.forEach((d, i) => d.setAttribute('aria-current', String(i === index)));
    const label = stopped ? 'Play the slides' : 'Pause the slides';
    toggle.textContent = stopped ? '▶' : '❚❚'; toggle.setAttribute('aria-label', label); toggle.title = label;
    viewport.setAttribute('aria-live', stopped ? 'polite' : 'off');
    host.classList.toggle('rotating', !stopped && !held);
    clearTimeout(timer);
    if (!stopped && !held) timer = window.setTimeout(() => show(index + 1), INTERVAL);
  }
  const hold = (on: boolean) => { held = on; show(index); };
  host.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hold(true); });
  host.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hold(false); });
  host.addEventListener('focusin', e => { if ((e.target as Element).matches(':focus-visible')) { stopped = true; show(index); } });
  document.addEventListener('visibilitychange', () => hold(document.hidden));
  let start: { x: number; y: number } | null = null;
  viewport.addEventListener('pointerdown', e => { start = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }; });
  viewport.addEventListener('pointerup', e => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y; start = null;
    if (Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx) / 2) { stopped = true; show(index + (dx < 0 ? 1 : -1)); }
  });
  host.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); stopped = true; show(index + (e.key === 'ArrowRight' ? 1 : -1)); }
  });
  show(0);
}

/** "Open demo": always this browser's demo scene, freshly reset to the furnished default (a new one the first time). */
function demoButton(a: HTMLElement, onError: (message: string) => void = () => {}) {
  a.addEventListener('click', async e => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (a.getAttribute('aria-busy')) return;
    const text = a.textContent; a.setAttribute('aria-busy', 'true'); a.textContent = 'Opening the demo…';
    const restore = () => { a.textContent = text; a.removeAttribute('aria-busy'); };
    try { location.assign(sceneURL(await openDemo())); addEventListener('pageshow', restore, { once: true }); }
    catch (error) { restore(); onError(error instanceof Error ? error.message : String(error)); }
  });
}

const story = document.getElementById('home-story'), picker = document.getElementById('home-location'), demo = document.getElementById('home-demo');
if (story) { carousel(story); story.after(h('footer', 'home-credits', clothingCredit('span'))); }   // the slides show dressed people
if (picker) {
  const selector = hierarchy({ place: 'home' });
  picker.replaceWith(selector.node);
  // Start the breadcrumb at the last scene this browser opened (a read only; the homepage creates nothing on load).
  void lastPlace().then(place => { if (place) selector.prefill(place); }).catch(() => {});
}
if (demo) {
  const problem = h('p', 'home-error'); problem.hidden = true; problem.setAttribute('role', 'alert');
  demo.closest('nav')?.after(problem);
  prefetchDemo(demo);
  demoButton(demo, message => { problem.textContent = 'The demo could not open. ' + message; problem.hidden = false; });
}
export {};
