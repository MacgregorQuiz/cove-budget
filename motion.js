// Movement explains what changed. It never delays or replaces the content.
(() => {
  'use strict';
  const calm = () => !globalThis.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pill = null, clear;
  // Slide the active tab from its last position after the header is rebuilt.
  function tabs() {
    const nav = document.querySelector('#header nav'), active = nav?.querySelector?.('button.active');
    if (!active?.getBoundingClientRect || !nav.append) return;
    const from = nav.getBoundingClientRect(), now = active.getBoundingClientRect();
    if (!now.width) return;
    const next = {left: now.left - from.left, top: now.top - from.top, width: now.width, height: now.height};
    const el = document.createElement('i');
    el.className = 'navPill';
    el.setAttribute('aria-hidden', 'true');
    for (const k in next) el.style[k] = next[k] + 'px';
    nav.append(el);
    const frame = r => ({left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px'});
    if (pill && !calm() && (pill.left !== next.left || pill.width !== next.width) && Math.abs(pill.top - next.top) < 4)
      el.animate([frame(pill), frame(next)], {duration: 380, easing: 'cubic-bezier(.3,1.25,.4,1)'});
    pill = next;
  }
  // Count up to the exact text already on the page, then put that text back.
  function count(el) {
    const text = el.textContent, m = /^([^\d]*)([\d,]+)(\.\d+)?$/.exec(text.trim());
    if (!m || el.children.length) return;
    const goal = Number(m[2].replace(/,/g, '') + (m[3] || '')), places = m[3] ? m[3].length - 1 : 0;
    if (goal < 10) return;
    const start = performance.now(), shape = {minimumFractionDigits: places, maximumFractionDigits: places};
    (function tick(now) {
      if (!el.isConnected) return;
      const t = Math.min(1, Math.max(0, (now - start) / 650)), eased = 1 - (1 - t) ** 4;
      el.textContent = t < 1 ? m[1] + (goal * eased).toLocaleString('en-CA', shape) : text;
      if (t < 1) requestAnimationFrame(tick);
    })(start);
  }
  function chart() {
    if (calm()) return;
    const columns = [...document.querySelectorAll('.stackHit')], gap = Math.min(35, 380 / (columns.length || 1));
    columns.forEach((c, i) => c.querySelectorAll('.stackSide').forEach(side => {
      const from = side.classList.contains('stackUp') ? 'inset(100% 0 0 0)' : 'inset(0 0 100% 0)';
      side.animate([{clipPath: from}, {clipPath: 'inset(0)'}], {duration: 520, delay: i * gap, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards'});
    }));
  }
  // Panels below the fold rise as they are reached. Anything a re-render draws is simply there.
  let watcher = null;
  function reveal() {
    watcher?.disconnect();
    if (!globalThis.IntersectionObserver) return;
    watcher = new IntersectionObserver(list => {
      for (const {target, isIntersecting} of list) if (isIntersecting) {
        watcher.unobserve(target);
        target.classList.add('seen');
        setTimeout(() => target.classList.remove('unseen', 'seen'), 1000);
      }
    }, {rootMargin: '0px 0px -7% 0px'});
    for (const el of main.querySelectorAll('.wrap > :is(section, div):not(.deskPrimary, .deskSections), .deskSections > *, .habitCard'))
      if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('unseen'); watcher.observe(el); }
  }
  function enter() {
    if (!main.classList || calm()) return;
    clearTimeout(clear);
    main.classList.remove('enter');
    void main.offsetWidth;
    [...main.querySelectorAll('.wrap > *, .deskSections > *, .rqList > *, .goalCard')].slice(0, 24).forEach((el, i) => el.style.setProperty('--i', Math.min(i, 9)));
    main.classList.add('enter');
    clear = setTimeout(() => main.classList.remove('enter'), 1400);
    chart();
    reveal();
    main.querySelectorAll('.habitScore strong, .homeNumber, .deskBalance strong, .monthSum strong, .stats .stat b, .rqTop strong').forEach(count);
  }
  globalThis.Motion = {tabs, enter, chart, calm};
})();
