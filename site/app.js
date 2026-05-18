/* =========================================================
   LIGHTSYNCEVENT — UI / interactions
   Lenis (smooth scroll) + GSAP/ScrollTrigger (scroll-driven
   animation), wired the same way as the Hubtown reference.
   ========================================================= */

(function () {
  const root = document.documentElement;
  const hasGsap   = typeof window.gsap === 'function' || typeof window.gsap === 'object';
  const hasLenis  = typeof window.Lenis === 'function';
  const hasST     = hasGsap && typeof window.ScrollTrigger !== 'undefined';

  // Tells CSS it can safely hide .reveal items pre-animation.
  // If GSAP never arrives, the class is never added → everything visible.
  if (hasGsap && hasST) root.classList.add('gsap-ready');

  // ---- Lenis smooth scroll ----
  // Lenis interpolates window.scrollY each frame, so any code reading
  // scrollY (e.g. the WebGL scene) gets buttery values for free.
  let lenis = null;
  if (hasLenis) {
    lenis = new window.Lenis({
      duration: 1.15,
      // exponential-out: starts fast, eases gently into target
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      // Touch devices have hardware momentum scrolling — overriding it
      // tends to feel worse than leaving it alone.
      smoothTouch: false,
      touchMultiplier: 1.6,
      wheelMultiplier: 1.0,
    });

    // Bind Lenis to GSAP's ticker (single RAF loop, no jitter)
    if (hasGsap) {
      lenis.on('scroll', () => window.ScrollTrigger && window.ScrollTrigger.update());
      window.gsap.ticker.add((time) => lenis.raf(time * 1000));
      window.gsap.ticker.lagSmoothing(0);
    } else {
      // Standalone Lenis loop if GSAP isn't available
      const raf = (time) => { lenis.raf(time); requestAnimationFrame(raf); };
      requestAnimationFrame(raf);
    }
  }

  // ---- GSAP setup ----
  if (hasGsap && hasST) {
    const { gsap, ScrollTrigger } = window;
    gsap.registerPlugin(ScrollTrigger);

    // Each .reveal triggers ONCE when it comes into view — clean,
    // no per-frame scrub cost. Stagger inside common parents.
    gsap.utils.toArray('.reveal').forEach((el) => {
      gsap.to(el, {
        opacity: 1,
        y: 0,
        duration: 0.9,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: el,
          start: 'top 88%',
          toggleActions: 'play none none none',
        },
      });
    });

    // Cinematic hero: as you scroll through the sticky 220vh wrapper,
    // the title slides up and fades out. The WebGL behind keeps rolling.
    const heroScene = document.querySelector('#hero');
    if (heroScene) {
      gsap.timeline({
        scrollTrigger: {
          trigger: heroScene,
          start: 'top top',
          end: 'bottom top',
          scrub: 0.6, // 0.6s smoothing on the scrub itself
        },
      })
      .to('.hero-content', { y: -100, opacity: 0, ease: 'none' }, 0)
      .to('.scroll-cue',   { opacity: 0, ease: 'none' }, 0);
    }

    // Refresh once everything has settled (fonts, images)
    window.addEventListener('load', () => ScrollTrigger.refresh());
  } else {
    // Fallback: if GSAP didn't load, immediately show all .reveal items.
    document.querySelectorAll('.reveal').forEach((el) => {
      el.style.opacity = '1';
      el.style.transform = 'none';
    });
  }

  // ---- Loader: hide when WebGL ready (or 3.5s fallback) ----
  const loader = document.getElementById('loader');
  function hideLoader() {
    if (!loader) return;
    loader.classList.add('gone');
    setTimeout(() => loader.remove(), 700);
  }
  window.addEventListener('webgl-ready', () => setTimeout(hideLoader, 500));
  setTimeout(hideLoader, 3500);

  // ---- Year ----
  const yEl = document.getElementById('year');
  if (yEl) yEl.textContent = new Date().getFullYear();

  // ---- Nav scrolled state (uses Lenis' scroll event if available) ----
  const nav = document.querySelector('.nav');
  function updateNav(y) {
    if (!nav) return;
    if (y > 24) nav.classList.add('scrolled');
    else nav.classList.remove('scrolled');
  }
  if (lenis) {
    lenis.on('scroll', ({ scroll }) => updateNav(scroll));
  } else {
    window.addEventListener('scroll', () => updateNav(window.scrollY), { passive: true });
    updateNav(window.scrollY);
  }

  // ---- Anchor links → route through Lenis for smooth-jump ----
  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href');
      if (!id || id === '#') return;
      const target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      if (lenis) {
        lenis.scrollTo(target, { offset: 0 });
      } else {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  // ---- Show-gallery images: try to load, fall back to gradient ----
  document.querySelectorAll('.show-image[data-img]').forEach((el) => {
    const src = el.getAttribute('data-img');
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      el.style.setProperty('--img', `url('${src}')`);
      el.classList.add('has-image');
    };
    img.src = src;
  });

  // ---- Contact form → mailto (works without backend) ----
  const form = document.getElementById('contact-form');
  const note = document.getElementById('form-note');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = new FormData(form);
      const name = (data.get('name') || '').toString().trim();
      const email = (data.get('email') || '').toString().trim();
      const type = (data.get('type') || '').toString().trim();
      const date = (data.get('date') || '').toString().trim();
      const message = (data.get('message') || '').toString().trim();

      if (!name || !email || !message) {
        if (note) {
          note.textContent = 'Bitte Name, E-Mail und Nachricht ausfüllen.';
          note.className = 'form-note error';
        }
        return;
      }

      const subject = `Anfrage LightSyncEvent — ${type || 'Event'}`;
      const bodyLines = [
        `Name: ${name}`,
        `E-Mail: ${email}`,
        `Eventtyp: ${type}`,
        date ? `Datum: ${date}` : null,
        '',
        'Nachricht:',
        message,
      ].filter(Boolean);

      window.location.href =
        'mailto:info@lightsyncevent.com' +
        '?subject=' + encodeURIComponent(subject) +
        '&body=' + encodeURIComponent(bodyLines.join('\n'));

      if (note) {
        note.textContent = 'Dein E-Mail-Programm öffnet sich — Anfrage absenden und fertig.';
        note.className = 'form-note success';
      }
    });
  }

  // ---- Subtle 3D tilt on cards (pointer-driven, RAF-throttled) ----
  const tiltCards = document.querySelectorAll('.service-card, .show-card, .direct-card');
  tiltCards.forEach((card) => {
    let raf = 0;
    card.addEventListener('pointermove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const y = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        card.style.transform = `perspective(800px) rotateX(${-y * 3}deg) rotateY(${x * 3}deg) translateY(-2px)`;
      });
    });
    card.addEventListener('pointerleave', () => {
      cancelAnimationFrame(raf);
      card.style.transform = '';
    });
  });
})();
