import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const DESKTOP = '(min-width: 992px) and (min-height: 720px)';

/**
 * Scroll and entrance effects. Loaded only here and only when the visitor
 * allows motion. The page is complete without them. Returns a clean-up.
 */
export function startLandingAnimations(host: HTMLElement): () => void {
  const all = (selector: string) => Array.from(host.querySelectorAll<HTMLElement>(selector));
  const mm = gsap.matchMedia(host);

  mm.add('(min-width: 1px)', () => {
    all('.si-reveal').forEach((el) =>
      gsap.fromTo(
        el,
        { y: 30, opacity: 0.3 },
        {
          y: 0,
          opacity: 1,
          duration: 0.8,
          delay: Number(el.dataset['delay'] || 0),
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: el, start: 'top 94%', once: true },
        },
      ),
    );

    gsap.from('.si-hero-copy > *', {
      y: 22,
      opacity: 0.3,
      duration: 0.9,
      stagger: 0.08,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
    });
    ['center', 'left', 'right'].forEach((side, i) =>
      gsap.from(`.si-hero-device-${side}`, {
        y: 65,
        duration: 1.5,
        delay: i * 0.22,
        ease: 'power3.out',
        clearProps: 'transform',
      }),
    );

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
        ease: 'power4.out',
        scrollTrigger: { trigger: '.si-footer-word', start: 'top 92%', once: true },
      },
    );

    all('.si-story2-panel').forEach((panel) =>
      gsap.fromTo(
        panel.querySelector('.si-story2-num'),
        { y: 45, opacity: 0.15 },
        { y: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: panel, start: 'top 80%', end: 'top 35%', scrub: true } },
      ),
    );

    gsap.fromTo(
      '.si-shop-float',
      { opacity: 0, scale: 0.75, y: 90 },
      {
        opacity: 1,
        scale: 1,
        y: 0,
        ease: 'none',
        stagger: 0.08,
        scrollTrigger: {
          trigger: '.si-shops-scroll',
          start: 'top 60%',
          end: () => '+=' + window.innerHeight * 0.9,
          scrub: true,
        },
      },
    );
  });

  mm.add(DESKTOP, () => {
    all('[data-parallax]').forEach((el) => {
      const amount = Number(el.dataset['parallax']);
      gsap.fromTo(
        el,
        { y: amount },
        { y: -amount, ease: 'none', scrollTrigger: { trigger: '.si-hero', start: 'top bottom', end: 'bottom top', scrub: 1.2 } },
      );
    });
    all('.si-story2-panel').forEach((panel, i) => {
      const turn = i === 1 ? -1 : 1;
      gsap.fromTo(
        panel.querySelector('.si-story2-phone'),
        { y: 50, rotate: 11 * turn },
        { y: -18, rotate: 4 * turn, ease: 'none', scrollTrigger: { trigger: panel, start: 'top bottom', end: 'top 100px', scrub: 1 } },
      );
    });
    gsap.fromTo(
      '.si-download',
      { scale: 0.94 },
      { scale: 1, ease: 'none', scrollTrigger: { trigger: '.si-download-section', start: 'top 95%', end: 'center 60%', scrub: 1 } },
    );
  });

  // Tabs and late images change the height, which moves every trigger.
  let frame = 0;
  const resized = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => ScrollTrigger.refresh());
  });
  resized.observe(host);

  return () => {
    cancelAnimationFrame(frame);
    resized.disconnect();
    mm.revert();
  };
}
