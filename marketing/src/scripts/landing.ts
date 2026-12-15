import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Observer } from 'gsap/Observer';

gsap.registerPlugin(ScrollTrigger, Observer);

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function initInteractions() {
  // Live bill demo
  const menu = document.querySelector<HTMLElement>('.si-demo-menu');
  const bill = document.querySelector<HTMLElement>('.si-demo-bill');
  if (menu && bill) {
    const items = bill.querySelectorAll<HTMLElement>('[data-bill-item]');
    const empty = bill.querySelector<HTMLElement>('.si-bill-empty');
    const total = bill.querySelector<HTMLElement>('[data-bill-total]');
    const list = bill.querySelector<HTMLElement>('[data-bill-list]');
    const splitResult = bill.querySelector<HTMLElement>('[data-split-result]');
    let selected: { name: string; price: number }[] = [];

    const money = (n: number) => '₦' + n.toLocaleString('en-NG');

    const render = () => {
      if (list) {
        list.innerHTML = selected
          .map(
            (i) =>
              `<div class="si-row"><span class="si-row__name"><span class="si-row__swatch">IQ</span>${i.name}</span><span class="si-row__amt">${money(i.price)}</span></div>`
          )
          .join('');
      }
      const sum = selected.reduce((a, b) => a + b.price, 0);
      if (total) total.textContent = money(sum);
      if (empty) empty.style.display = selected.length ? 'none' : 'block';
      if (splitResult) {
        splitResult.innerHTML = selected.length
          ? `<strong>${money(sum)}</strong> · ${selected.length} item${selected.length > 1 ? 's' : ''} · Table 12`
          : 'Add items to build the table bill.';
      }
    };

    menu.querySelectorAll<HTMLButtonElement>('.si-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        selected.push({
          name: chip.dataset.name || 'Item',
          price: Number(chip.dataset.price || 0),
        });
        gsap.fromTo(chip, { scale: 0.94 }, { scale: 1, duration: 0.35, ease: 'back.out(3)' });
        render();
      });
    });

    bill.querySelectorAll<HTMLButtonElement>('.si-split-bar button').forEach((btn) => {
      btn.addEventListener('click', () => {
        bill.querySelectorAll('.si-split-bar button').forEach((b) => b.classList.remove('is-on'));
        btn.classList.add('is-on');
      });
    });

    render();
  }

  // Pricing toggle
  const toggle = document.querySelector<HTMLElement>('.si-billing-toggle');
  if (toggle) {
    toggle.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        toggle.querySelectorAll('button').forEach((b) => b.classList.remove('is-on'));
        btn.classList.add('is-on');
        const yearly = btn.dataset.cycle === 'year';
        document.querySelectorAll<HTMLElement>('[data-price]').forEach((el) => {
          const v = Number(el.dataset.price || 0);
          el.textContent = yearly ? `₦${Math.round(v * 10).toLocaleString('en-NG')}` : `₦${v.toLocaleString('en-NG')}`;
        });
        document.querySelectorAll<HTMLElement>('[data-cycle-label]').forEach((el) => {
          el.textContent = yearly ? '/year' : '/month';
        });
      });
    });
  }

  // Tablet tabs
  const tabs = document.querySelector<HTMLElement>('.si-desktop-tabs');
  const stage = document.querySelector<HTMLElement>('.si-desktop-stage');
  if (tabs && stage) {
    const label = stage.querySelector<HTMLElement>('[data-stage-label]');
    tabs.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        tabs.querySelectorAll('button').forEach((b) => b.classList.remove('is-on'));
        btn.classList.add('is-on');
        if (label) label.textContent = btn.dataset.label || 'Overview';
        gsap.fromTo(stage.querySelector('.si-desktop-monitor'), { opacity: 0.4, y: 14 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' });
      });
    });
  }
}

function initSmoothAnchors() {
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const id = link.getAttribute('href')?.slice(1);
      if (!id) return;
      const target = document.getElementById(id);
      if (!target) return;
      event.preventDefault();
      history.pushState(null, '', '#' + id);
      const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - 84);
      window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    });
  });
}

function initAnimations() {
  const mm = gsap.matchMedia();

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    gsap.utils.toArray<HTMLElement>('.si-reveal').forEach((el) => {
      const delay = Number(el.dataset.delay || 0);
      gsap.fromTo(
        el,
        { y: 30, opacity: 0.3 },
        {
          y: 0,
          opacity: 1,
          duration: 0.8,
          delay,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: el, start: 'top 94%', once: true },
        }
      );
    });

    gsap.from('.si-hero-copy > *', {
      y: 22,
      opacity: 0.3,
      duration: 0.9,
      stagger: 0.08,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
    });

    const heroDevice = { y: 65, duration: 1.5, ease: 'power3.out', clearProps: 'transform' };
    gsap.from('.si-hero-device-center', heroDevice);
    gsap.from('.si-hero-device-left', { ...heroDevice, delay: 0.25 });
    gsap.from('.si-hero-device-right', { ...heroDevice, delay: 0.45 });

    gsap.to('.si-progress', {
      scaleX: 1,
      ease: 'none',
      scrollTrigger: { trigger: '.si-page', start: 'top top', end: 'bottom bottom', scrub: 0.2 },
    });

    gsap.fromTo(
      '.si-footer-word span',
      { yPercent: 105, opacity: 0 },
      {
        yPercent: 0,
        opacity: 1,
        duration: 1.3,
        stagger: 0.07,
        ease: 'power4.out',
        scrollTrigger: { trigger: '.si-footer-word', start: 'top 92%', toggleActions: 'play none none reverse' },
      }
    );

    gsap.utils.toArray<HTMLElement>('.si-story2-panel').forEach((panel) => {
      const num = panel.querySelector<HTMLElement>('.si-story2-num');
      if (!num) return;
      gsap.fromTo(num, { y: 45, opacity: 0.15 }, {
        y: 0,
        opacity: 1,
        ease: 'none',
        scrollTrigger: { trigger: panel, start: 'top 80%', end: 'top 35%', scrub: true },
      });
    });

    const shopScroll = document.querySelector<HTMLElement>('.si-shops-scroll');
    const shopFloats = gsap.utils.toArray<HTMLElement>('.si-shop-float');
    const shopCue = document.querySelector<HTMLElement>('.si-shops-cue');
    if (shopScroll && shopFloats.length) {
      gsap.fromTo(shopFloats,
        { opacity: 0, scale: 0.75, y: 90 },
        {
          opacity: 1, scale: 1, y: 0, ease: 'none', stagger: 0.08,
          scrollTrigger: { trigger: shopScroll, start: 'top top', end: () => '+=' + window.innerHeight * 0.6, scrub: true },
        }
      );
      gsap.to(shopFloats, {
        opacity: 0, scale: 0.85, y: -70, ease: 'none', stagger: 0.06,
        scrollTrigger: { trigger: shopScroll, start: () => '+=' + window.innerHeight * 1.1, end: () => '+=' + window.innerHeight * 1.6, scrub: true },
      });
      if (shopCue) {
        gsap.to(shopCue, {
          opacity: 0, ease: 'none',
          scrollTrigger: { trigger: shopScroll, start: 'top top', end: () => '+=' + window.innerHeight * 0.25, scrub: true },
        });
      }
    }
  });

  mm.add('(min-width: 992px) and (min-height: 720px) and (prefers-reduced-motion: no-preference)', () => {
    const panels = gsap.utils.toArray<HTMLElement>('.si-story-panel');
    panels.forEach((panel, i) => {
      const next = panels[i + 1];
      const surface = panel.querySelector('.si-story-surface');
      const phone = panel.querySelector('.si-story-phone');
      if (next && surface) {
        gsap.to(surface, {
          scale: 0.94,
          ease: 'none',
          scrollTrigger: { trigger: next, start: 'top 85%', end: 'top 100px', scrub: true },
        });
      }
      if (phone) {
        gsap.fromTo(
          phone,
          { y: 50, rotate: i === 1 ? -11 : 11 },
          {
            y: -18,
            rotate: i === 1 ? -4 : 4,
            ease: 'none',
            scrollTrigger: { trigger: panel, start: 'top bottom', end: 'top 100px', scrub: 1 },
          }
        );
      }
    });

    gsap.utils.toArray<HTMLElement>('[data-parallax]').forEach((el) => {
      const amount = Number(el.dataset.parallax || 0);
      const scene = el.closest('[data-scene]') || el;
      gsap.fromTo(
        el,
        { y: amount },
        { y: -amount, ease: 'none', scrollTrigger: { trigger: scene, start: 'top bottom', end: 'bottom top', scrub: 1.2 } }
      );
    });

    gsap.utils.toArray<HTMLElement>('.si-orbit-photo').forEach((el, i) => {
      gsap.fromTo(
        el,
        { scale: 0.65, rotate: (i % 2 ? 1 : -1) * 18 },
        {
          scale: 1.04,
          rotate: (i % 2 ? 1 : -1) * 5,
          ease: 'none',
          scrollTrigger: { trigger: '.si-universe__stage', start: 'top bottom', end: 'bottom top', scrub: 1.1 },
        }
      );
    });

    gsap.fromTo(
      '.si-desktop-monitor',
      { rotateX: 9, y: 70, scale: 0.91 },
      {
        rotateX: 0,
        y: 0,
        scale: 1,
        ease: 'none',
        scrollTrigger: { trigger: '.si-desktop-stage', start: 'top 95%', end: 'center 55%', scrub: 1 },
      }
    );

    gsap.fromTo(
      '.si-download',
      { scale: 0.94, borderRadius: 65 },
      {
        scale: 1,
        borderRadius: 32,
        ease: 'none',
        scrollTrigger: { trigger: '.si-download-section', start: 'top 95%', end: 'center 60%', scrub: 1 },
      }
    );
  });

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    gsap.utils.toArray<HTMLElement>('[data-count]').forEach((el) => {
      const target = Number(el.dataset.count || 0);
      const original = el.textContent || '';
      const value = { n: 0 };
      gsap.to(value, {
        n: target,
        duration: 1.4,
        ease: 'power2.out',
        scrollTrigger: { trigger: el, start: 'top 92%', once: true },
        onUpdate: () => {
          el.textContent = original.replace(String(target), String(Math.round(value.n)));
        },
      });
    });

    gsap.utils.toArray<HTMLElement>('.si-flow').forEach((el) => {
      el.classList.add('is-ready');
      ScrollTrigger.create({
        trigger: el,
        start: 'top 70%',
        once: true,
        onEnter: () => el.classList.add('is-live'),
      });
      gsap.fromTo(
        el.querySelectorAll('.si-flow-card'),
        { y: 34, opacity: 0.25 },
        {
          y: 0,
          opacity: 1,
          duration: 0.7,
          stagger: 0.1,
          ease: 'power3.out',
          scrollTrigger: { trigger: el, start: 'top 78%', once: true },
        }
      );
    });
  });

  mm.add('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)', () => {
    gsap.utils.toArray<HTMLElement>('.si-tile, .si-flow-card, .si-card, .si-plan').forEach((el) => {
      el.classList.add('si-spot');
      const move = (e: PointerEvent) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
        el.style.setProperty('--rx', ((0.5 - y) * 5).toFixed(2) + 'deg');
        el.style.setProperty('--ry', ((x - 0.5) * 5).toFixed(2) + 'deg');
      };
      const reset = () => {
        el.style.setProperty('--mx', '50%');
        el.style.setProperty('--my', '50%');
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerleave', reset);
    });
  });

  const refresh = () => ScrollTrigger.refresh();
  let frame = 0;
  const queueRefresh = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(refresh);
  };
  const observer = new ResizeObserver(queueRefresh);
  observer.observe(document.body);
  document.fonts?.ready.then(queueRefresh);
  window.addEventListener('load', queueRefresh);
}

function initSectionControls() {
  document.querySelectorAll<HTMLButtonElement>('[data-tab-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const group = btn.dataset.tabGroup;
      const target = btn.dataset.tabTarget;
      document.querySelectorAll<HTMLButtonElement>(`[data-tab-group="${group}"]`).forEach((b) => b.classList.remove('is-on'));
      btn.classList.add('is-on');
      document.querySelectorAll<HTMLElement>(`[data-panel-group="${group}"]`).forEach((panel) => {
        panel.classList.toggle('is-on', panel.id === target);
      });
      ScrollTrigger.refresh();
    });
  });

  const desktop = document.querySelector<HTMLElement>('#desktop');
  if (desktop) {
    const label = desktop.querySelector<HTMLElement>('[data-stage-label]');
    const monitor = desktop.querySelector<HTMLElement>('.si-desktop-monitor');
    desktop.querySelectorAll<HTMLButtonElement>('button[data-label]').forEach((btn) => {
      btn.addEventListener('click', () => {
        desktop.querySelectorAll('button[data-label]').forEach((b) => b.classList.remove('is-on'));
        btn.classList.add('is-on');
        if (label && label instanceof HTMLImageElement && btn.dataset.screen) {
          label.src = btn.dataset.screen;
          label.alt = `ServeIQ ${btn.dataset.label || 'tablet'} screen`;
        }
        if (monitor) gsap.fromTo(monitor, { opacity: 0.45, y: 14 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' });
      });
    });
  }

  const offline = document.querySelector<HTMLButtonElement>('#offline-switch');
  if (offline) {
    const label = document.querySelector<HTMLElement>('#offline-label');
    const jobs = document.querySelector<HTMLElement>('#offline-jobs-text');
    offline.addEventListener('click', () => {
      const isOff = offline.classList.toggle('is-off');
      offline.setAttribute('aria-pressed', String(isOff));
      if (label) label.textContent = isOff ? 'Internet back · reconnecting' : 'Internet off · tap to reconnect';
      if (jobs) jobs.textContent = isOff ? 'Everything synced · no jobs waiting' : '2 jobs waiting for internet';
    });
  }

  document.querySelectorAll<HTMLButtonElement>('.si-catalog-add').forEach((btn) => {
    btn.addEventListener('click', () => {
      const original = btn.textContent;
      btn.textContent = 'Added';
      window.setTimeout(() => { btn.textContent = original; }, 1200);
    });
  });
}

initInteractions();
initSectionControls();
initSmoothAnchors();
if (!reduce) initAnimations();
