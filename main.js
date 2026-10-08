/* ============================================================================
   Xolani Mchunu — portfolio
   - 400vh sticky hero: three scroll-locked typography phases (rAF, transition:none)
   - quiet nav: scrolled state + accessible mobile menu
   - light/dark theme toggle (saved choice, else follows the OS setting)
   - project tag filter with aria state and live result count
   - GSAP motion layer: hero intro, ambient background, card reveals + tilt,
     photo reveals, marquee, timeline draw. Decoration only: with reduced
     motion or without GSAP none of it runs and the page stays complete.
   - text motion: decode (scramble) labels, scroll-scrubbed 3D word flips in
     the hero, reading highlight in About, letter-roll hover on links/buttons
   ========================================================================== */
(() => {
    'use strict';

    const root = document.documentElement;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const hasGsap = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
    const hasFlip = hasGsap && typeof window.Flip !== 'undefined';
    const hasSplit = hasGsap && typeof window.SplitText !== 'undefined';
    const hasScramble = hasGsap && typeof window.ScrambleTextPlugin !== 'undefined';

    if (hasGsap) {
        gsap.registerPlugin(ScrollTrigger);
        if (hasFlip) gsap.registerPlugin(Flip);
        if (hasSplit) gsap.registerPlugin(SplitText);
        if (hasScramble) gsap.registerPlugin(ScrambleTextPlugin);
    }

    /* ---------- Theme: light / dark ---------- */
    // The inline <head> script already set data-theme before first paint.
    const themeBtn = document.getElementById('theme-toggle');
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const systemLight = window.matchMedia('(prefers-color-scheme: light)');

    const savedTheme = () => {
        try { return localStorage.getItem('theme'); } catch (e) { return null; }
    };

    const applyTheme = (theme) => {
        root.dataset.theme = theme;
        if (themeMeta) themeMeta.content = theme === 'light' ? '#f7f5f0' : '#08090d';
        if (themeBtn) {
            const label = `Switch to ${theme === 'light' ? 'dark' : 'light'} mode`;
            themeBtn.setAttribute('aria-label', label);
            themeBtn.title = label;
        }
    };

    // New theme spreads out in a circle from the toggle where View Transitions exist
    const switchTheme = (next) => {
        const commit = () => {
            applyTheme(next);
            try { localStorage.setItem('theme', next); } catch (e) { /* storage blocked: lasts this visit */ }
        };
        if (!document.startViewTransition || reduceMotion.matches || !themeBtn) {
            commit();
            return;
        }
        const r = themeBtn.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
        document.startViewTransition(commit).ready.then(() => {
            root.animate(
                { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
                { duration: 650, easing: 'cubic-bezier(0.645, 0.045, 0.355, 1)', pseudoElement: '::view-transition-new(root)' }
            );
        }).catch(() => { /* transition skipped: theme is already applied */ });
    };

    applyTheme(root.dataset.theme === 'light' ? 'light' : 'dark');

    if (themeBtn) {
        themeBtn.addEventListener('click', () => {
            switchTheme(root.dataset.theme === 'light' ? 'dark' : 'light');
        });
    }

    // Track OS changes until the visitor picks a theme themselves
    systemLight.addEventListener('change', (e) => {
        if (!savedTheme()) applyTheme(e.matches ? 'light' : 'dark');
    });

    /* ---------- Hero: progress-locked typography ---------- */
    const hero = document.getElementById('hero-section');
    const phases = {
        0: document.getElementById('phase-0'),
        1: document.getElementById('phase-1'),
        2: document.getElementById('phase-2'),
    };
    const ctas = document.getElementById('phase-0-ctas');

    const clamp01 = (v) => Math.max(0, Math.min(1, v));

    // enter/exit are viewport-vh fractions of the 400vh scroll distance
    const model = {
        0: { enter: [-0.14, 0], exit: [0.2, 0.42] }, // fully visible before any scroll
        1: { enter: [0.3, 0.5], exit: [0.54, 0.74] },
        2: { enter: [0.7, 0.85], exit: [0.94, 1.05] },  // last phase, stays until the end
    };

    function phaseOpacity(p, seg) {
        const [en0, en1] = seg.enter;
        const [ex0, ex1] = seg.exit;
        let o = 1;
        if (p < en0) return 0;
        if (p < en1) o = (p - en0) / (en1 - en0);
        if (p > ex0) {
            if (p >= ex1) return 0;
            o = Math.min(o, 1 - (p - ex0) / (ex1 - ex0));
        }
        return o;
    }

    function render() {
        const total = hero.offsetHeight - window.innerHeight;
        const p = total > 0 ? clamp01(window.scrollY / total) : 0;
        for (const [key, el] of Object.entries(phases)) {
            const o = phaseOpacity(p, model[key]);
            el.style.opacity = o.toFixed(3);
            el.style.transform = `translate(-50%, calc(-50% + ${(1 - o) * 28}px))`;
            el.style.pointerEvents = o > 0.05 ? '' : 'none';
        }
        if (ctas) ctas.style.pointerEvents = phases[0].style.opacity > 0.05 ? '' : 'none';
    }

    let ticking = false;
    const onScroll = () => {
        if (reduceMotion.matches) return;
        if (!ticking) {
            ticking = true;
            requestAnimationFrame(() => {
                render();
                ticking = false;
            });
        }
    };

    /* ---------- Header: scrolled state ---------- */
    const header = document.getElementById('site-header');
    const onHeader = () => {
        if (header) header.classList.toggle('is-scrolled', window.scrollY > 24);
    };

    /* ---------- Mobile nav ---------- */
    const toggle = document.getElementById('nav-toggle');
    const nav = document.getElementById('site-nav');
    const setMenu = (open) => {
        if (!toggle || !nav) return;
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        nav.classList.toggle('is-open', open);
    };
    const closeMenu = () => setMenu(false);

    if (toggle && nav) {
        toggle.addEventListener('click', (e) => {
            e.stopPropagation();
            setMenu(toggle.getAttribute('aria-expanded') !== 'true');
        });
        nav.addEventListener('click', (e) => {
            if (e.target.closest('a')) closeMenu();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeMenu();
        });
        window.addEventListener('resize', () => {
            if (window.innerWidth > 768) closeMenu();
        });
    }

    /* ---------- Project filter ---------- */
    const bar = document.querySelector('.filter-bar');
    const grid = document.getElementById('project-grid');
    const status = document.getElementById('filter-status');
    const cards = grid ? [...grid.querySelectorAll('.project-card')] : [];

    const updateStatus = () => {
        const visible = cards.filter((c) => !c.classList.contains('is-hidden')).length;
        if (status) {
            status.textContent = visible === cards.length
                ? `Showing all ${cards.length} projects`
                : `${visible} of ${cards.length} projects shown`;
        }
    };

    const applyFilter = (filter) => {
        for (const card of cards) {
            const tags = (card.dataset.tags || '').split(/\s+/).filter(Boolean);
            const show = filter === 'all' || tags.includes(filter);
            card.classList.toggle('is-hidden', !show);
        }
    };

    // Flip glides cards to their new places; the grid's height is tweened
    // because absolutely-positioned cards would otherwise collapse it.
    let flipAnim = null;
    let heightAnim = null;
    const filterWithFlip = (filter) => {
        if (flipAnim) flipAnim.progress(1);
        if (heightAnim) heightAnim.progress(1);
        // Flip restores each card's recorded opacity when it finishes, so cards
        // still waiting for their scroll reveal would come back invisible.
        // The visitor is using the grid now: show them all before recording.
        gsap.set(cards, { autoAlpha: 1, y: 0 });
        const state = Flip.getState(cards);
        const from = grid.offsetHeight;
        applyFilter(filter);
        const to = grid.offsetHeight;
        heightAnim = gsap.fromTo(grid, { height: from }, {
            height: to, duration: 0.7, ease: 'power3.inOut', clearProps: 'height',
        });
        flipAnim = Flip.from(state, {
            duration: 0.7,
            ease: 'power3.inOut',
            absolute: true,
            scale: false, // resize rather than scale, so card text never squashes mid-flight
            onEnter: (els) => gsap.fromTo(els, { autoAlpha: 0, scale: 0.92 }, { autoAlpha: 1, scale: 1, duration: 0.6, delay: 0.1 }),
            onLeave: (els) => gsap.to(els, { autoAlpha: 0, scale: 0.92, duration: 0.35 }),
            onComplete: () => ScrollTrigger.refresh(),
        });
    };

    if (bar && grid) {
        bar.addEventListener('click', (e) => {
            const btn = e.target.closest('.filter-btn');
            if (!btn) return;
            const filter = btn.dataset.filter;

            bar.querySelectorAll('.filter-btn').forEach((b) => {
                const active = b === btn;
                b.classList.toggle('is-active', active);
                b.setAttribute('aria-pressed', String(active));
            });

            if (hasFlip && !reduceMotion.matches) filterWithFlip(filter);
            else applyFilter(filter);
            updateStatus();
        });
        updateStatus();
    }

    /* ---------- Footer year ---------- */
    const yr = document.getElementById('year');
    if (yr) yr.textContent = String(new Date().getFullYear());

    /* ---------- Motion (GSAP) ---------- */
    const onScrollIn = (trigger, start = 'top 86%') => ({ trigger, start, once: true });

    // ScrambleText settings that "decode" an element back to its own text,
    // left to right, out of random characters of the same case
    const decode = (el, chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') => ({
        text: el.textContent.trim(), chars, revealDelay: 0.25, speed: 0.55, tweenLength: false,
    });

    // Header, eyebrow, headline words, sub and CTAs rise in on load
    function heroIntro() {
        const title = document.querySelector('.hero-title');
        const words = hasSplit
            ? SplitText.create(title, { type: 'words', mask: 'words', wordsClass: 'split-word', tag: 'span' }).words
            : title;
        const eyebrow = document.querySelector('.phase-0 .eyebrow');
        const intro = gsap.timeline({ defaults: { ease: 'power3.out' } })
            .from(header, { autoAlpha: 0, y: -16, duration: 0.8 }, 0.1)
            .from(eyebrow, { autoAlpha: 0, y: 14, duration: 0.8 }, 0.2)
            .from(words, { yPercent: 115, autoAlpha: hasSplit ? 1 : 0, duration: 1.1, ease: 'expo.out', stagger: 0.07 }, 0.3)
            .from('.hero-sub', { autoAlpha: 0, y: 18, duration: 0.9 }, 0.75)
            .from('#phase-0-ctas .btn', { autoAlpha: 0, y: 18, duration: 0.8, stagger: 0.1 }, 0.9);
        // the name decodes out of random letters while it fades in
        if (hasScramble && eyebrow) intro.to(eyebrow, { duration: 1.4, ease: 'none', scrambleText: decode(eyebrow) }, 0.2);
        // start states are applied now, so the CSS pre-hide can go without a flash
        root.classList.remove('motion-pending');

        // The room pushes in as you scroll through the hero. The layer is fixed
        // behind the whole page now, so this stays a whisper: at 1.15 it would
        // zoom the backdrop under every later section too.
        const backdrop = document.querySelector('.ascend-backdrop')
            || document.getElementById('hero-video');
        if (backdrop) {
            gsap.fromTo(backdrop, { scale: 1 }, {
                scale: 1.045,
                ease: 'none',
                scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom bottom', scrub: true },
            });
        }
    }

    // Drifting glows behind the content; idle while the hero covers the page
    function ambient() {
        const drifts = gsap.utils.toArray('.ambient-orb').map((orb) => gsap.to(orb, {
            x: () => gsap.utils.random(-0.12, 0.12) * window.innerWidth,
            y: () => gsap.utils.random(-0.1, 0.1) * window.innerHeight,
            scale: () => gsap.utils.random(0.85, 1.2),
            duration: () => gsap.utils.random(12, 20),
            ease: 'sine.inOut',
            repeat: -1,
            repeatRefresh: true,
            paused: true,
        }));
        const sync = (self) => drifts.forEach((t) => (self.isActive ? t.pause() : t.play()));
        ScrollTrigger.create({ trigger: hero, start: 'top top', end: 'bottom bottom', onToggle: sync, onRefresh: sync });
    }

    function scrollProgress() {
        gsap.to('.scroll-progress', { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } });
    }

    // Endless tech belt: speeds up with scroll velocity, slows under the cursor
    function marquee() {
        const strip = document.getElementById('stack-marquee');
        const track = strip && strip.querySelector('.marquee-track');
        if (!track) return () => { };

        const clones = [...track.children].map((li) => {
            const copy = li.cloneNode(true);
            copy.setAttribute('aria-hidden', 'true');
            const img = copy.querySelector('img');
            if (img) img.alt = '';
            track.appendChild(copy);
            return copy;
        });

        const loop = gsap.to(track, { xPercent: -50, duration: 42, ease: 'none', repeat: -1 });
        const settle = gsap.delayedCall(0.25, () => {
            gsap.to(loop, { timeScale: 1, duration: 1.2, ease: 'power2.out', overwrite: true });
        }).pause();
        const sync = (self) => (self.isActive ? loop.play() : loop.pause());
        ScrollTrigger.create({
            trigger: strip,
            start: 'top bottom',
            end: 'bottom top',
            onToggle: sync,
            onRefresh: sync,
            onUpdate: (self) => {
                const boost = 1 + Math.min(Math.abs(self.getVelocity()) / 400, 5);
                gsap.to(loop, { timeScale: boost, duration: 0.2, overwrite: true });
                settle.restart(true);
            },
        });

        const slow = () => gsap.to(loop, { timeScale: 0.25, duration: 0.6, overwrite: true });
        const cruise = () => gsap.to(loop, { timeScale: 1, duration: 0.6, overwrite: true });
        strip.addEventListener('pointerenter', slow);
        strip.addEventListener('pointerleave', cruise);
        return () => {
            clones.forEach((c) => c.remove());
            strip.removeEventListener('pointerenter', slow);
            strip.removeEventListener('pointerleave', cruise);
        };
    }

    // Eyebrow rule draws in while its label decodes; section titles (and the
    // trust-strip line) rise word by word out of a mask
    function headings() {
        gsap.utils.toArray('.section-eyebrow').forEach((el) => {
            gsap.fromTo(el, { '--rule': 0, autoAlpha: 0, x: -12 }, {
                '--rule': 1, autoAlpha: 1, x: 0, duration: 0.9, ease: 'power3.out', scrollTrigger: onScrollIn(el, 'top 90%'),
            });
            if (hasScramble) {
                gsap.to(el, { duration: 1.1, ease: 'none', scrambleText: decode(el), scrollTrigger: onScrollIn(el, 'top 90%') });
            }
        });
        if (!hasSplit) return;
        gsap.utils.toArray('.section-title, .stack-lead').forEach((title) => {
            const split = SplitText.create(title, { type: 'words', mask: 'words', wordsClass: 'split-word', tag: 'span' });
            gsap.from(split.words, {
                yPercent: 115, duration: 1.1, ease: 'expo.out', stagger: 0.06, scrollTrigger: onScrollIn(title),
            });
        });
    }

    // Hero phases 1 and 2: each word flips up in 3D as you scroll into it. The
    // timeline spans the whole hero, so its time equals the same scroll
    // progress render() uses, and the words land inside each phase's fade-in.
    function heroPhaseWords() {
        if (!hasSplit) return;
        const words = (sel) => SplitText.create(sel, { type: 'words', wordsClass: 'flip-word', tag: 'span' }).words;
        const flip = {
            rotationX: -95, yPercent: 40, opacity: 0, transformOrigin: '50% 100%',
            transformPerspective: 600, duration: 0.05, ease: 'power2.out',
        };
        gsap.timeline({ scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom bottom', scrub: 0.4 } })
            .from(words('#phase-1 .phase-line'), { ...flip, stagger: { amount: 0.13 } }, 0.3)   // phase 1 fades in 0.3–0.5
            .from(words('#phase-2 .phase-line'), { ...flip, stagger: { amount: 0.08 } }, 0.7)   // phase 2 fades in 0.7–0.85
            .from(words('#phase-2 .phase-note'), { ...flip, rotationX: -60, stagger: { amount: 0.06 } }, 0.77)
            .set({}, {}, 1); // pad to 1 so timeline time == hero scroll progress
    }

    // About: paragraphs start as ghost text and each word lights up as you read down
    function readingHighlight() {
        if (!hasSplit) return;
        gsap.utils.toArray('.about-copy p').forEach((p) => {
            const words = SplitText.create(p, { type: 'words', tag: 'span' }).words;
            gsap.fromTo(words, { opacity: 0.16 }, {
                opacity: 1,
                ease: 'none',
                stagger: 0.1,
                scrollTrigger: { trigger: p, start: 'top 82%', end: 'bottom 52%', scrub: 0.3 },
            });
        });
    }

    // Project URLs decode in the browser bars as their cards arrive
    function urlDecode() {
        if (!hasScramble) return;
        ScrollTrigger.batch('.browser-bar .url', {
            start: 'top 92%',
            once: true,
            onEnter: (els) => els.forEach((el, i) => gsap.to(el, {
                duration: 1, delay: 0.15 + i * 0.08, ease: 'none',
                scrambleText: decode(el, 'abcdefghijklmnopqrstuvwxyz0123456789-.'),
            })),
        });
    }

    // Letter roll on hover/focus: the label becomes two stacked copies split into
    // characters; the top copy's letters slide up and out one after another as
    // the bottom copy's slide in. The host keeps its name via aria-label.
    function letterRoll() {
        if (!hasSplit) return () => { };
        const undo = [];
        gsap.utils.toArray('.site-nav a, .footer-links a, .btn').forEach((host) => {
            const textNodes = [...host.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
            if (!textNodes.length) return;
            const label = textNodes.map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();

            const roll = document.createElement('span');
            roll.className = 'roll';
            roll.setAttribute('aria-hidden', 'true');
            const rows = [0, 1].map(() => {
                const row = document.createElement('span');
                row.className = 'roll-row';
                row.textContent = label;
                roll.appendChild(row);
                return SplitText.create(row, { type: 'chars', charsClass: 'roll-char', tag: 'span', aria: 'none' }).chars;
            });
            host.insertBefore(roll, textNodes[0]);
            textNodes.forEach((n) => n.remove());
            const hadLabel = host.hasAttribute('aria-label');
            if (!hadLabel) host.setAttribute('aria-label', label);

            const slide = { yPercent: -100, duration: 0.42, ease: 'power3.inOut', stagger: 0.016 };
            const tl = gsap.timeline({ paused: true })
                .to(rows[0], slide, 0)
                .to(rows[1], slide, 0);
            const play = () => tl.play();
            const back = () => tl.reverse();
            ['pointerenter', 'focus'].forEach((t) => host.addEventListener(t, play));
            ['pointerleave', 'blur'].forEach((t) => host.addEventListener(t, back));

            undo.push(() => {
                ['pointerenter', 'focus'].forEach((t) => host.removeEventListener(t, play));
                ['pointerleave', 'blur'].forEach((t) => host.removeEventListener(t, back));
                textNodes.forEach((n) => host.insertBefore(n, roll));
                roll.remove();
                if (!hadLabel) host.removeAttribute('aria-label');
            });
        });
        return () => undo.forEach((fn) => fn());
    }

    // Cards and blocks fade up in staggered batches as they enter
    function reveals() {
        // About paragraphs are left out: readingHighlight() animates their words
        const groups = ['.skill-item', '.project-card', '.edu-card', '.timeline-item',
            '.about-cta', '.contact-details', '.contact-form', '.site-footer .wrap > *'];
        for (const sel of groups) {
            const els = gsap.utils.toArray(sel);
            if (!els.length) continue;
            gsap.set(els, { autoAlpha: 0, y: 44 });
            ScrollTrigger.batch(els, {
                start: 'top 90%',
                once: true,
                onEnter: (batch) => gsap.to(batch, {
                    autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08, overwrite: true,
                }),
            });
        }
    }

    // Portrait wipes up into view, chips pop in and float, the frame's light orbits
    function aboutPhoto() {
        const frame = document.querySelector('.photo-frame');
        if (!frame) return;
        const chips = gsap.utils.toArray('.photo-chip');

        const spin = gsap.to(frame, { '--angle': '360deg', duration: 7, ease: 'none', repeat: -1 });
        ScrollTrigger.create({
            trigger: frame, start: 'top bottom', end: 'bottom top',
            onToggle: (self) => (self.isActive ? spin.play() : spin.pause()),
        });

        gsap.timeline({ scrollTrigger: onScrollIn(frame, 'top 80%') })
            .from(frame, { clipPath: 'inset(100% 0% 0% 0% round 18px)', duration: 1.2, ease: 'expo.inOut', clearProps: 'clipPath' })
            .from(frame.querySelector('img'), { scale: 1.25, duration: 1.6, ease: 'expo.out' }, 0.2)
            .from(chips, { autoAlpha: 0, scale: 0.6, y: 20, duration: 0.7, ease: 'back.out(1.8)', stagger: 0.12 }, 0.8);

        // float on yPercent so it never fights the entrance tween's y
        chips.forEach((chip, i) => gsap.to(chip, {
            yPercent: i % 2 ? 28 : -28, duration: 2.6 + i * 0.4, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: i * 0.3,
        }));

        gsap.to('.about-photo', {
            yPercent: -8, ease: 'none', scrollTrigger: { trigger: '#about', start: 'top bottom', end: 'bottom top', scrub: true },
        });
    }

    // Screenshots (and placeholder monograms) drift inside their frames on scroll
    function projectShots() {
        gsap.utils.toArray('.project-shot img, .art-mono').forEach((el) => {
            gsap.fromTo(el, { yPercent: -5 }, {
                yPercent: 5,
                ease: 'none',
                scrollTrigger: { trigger: el.closest('.project-card'), start: 'top bottom', end: 'bottom top', scrub: true },
            });
        });

        // the discs behind the glass cards travel at their own speeds, so the
        // frosted panes visibly slide over them (scroll-linked only: no idle
        // animation re-blurring the cards every frame)
        const travel = [220, -160, 260, -200];
        gsap.utils.toArray('.glass-blob').forEach((blob, i) => {
            gsap.fromTo(blob, { y: travel[i % travel.length] }, {
                y: -travel[i % travel.length],
                ease: 'none',
                scrollTrigger: { trigger: '#projects', start: 'top bottom', end: 'bottom top', scrub: true },
            });
        });
    }

    // The timeline's teal line draws down with scroll and lights each dot it reaches
    function timeline() {
        const line = document.querySelector('.timeline');
        if (!line) return;
        gsap.fromTo(line, { '--progress': 0 }, {
            '--progress': 1, ease: 'none', scrollTrigger: { trigger: line, start: 'top 75%', end: 'bottom 55%', scrub: 0.6 },
        });
        gsap.utils.toArray('.timeline-item').forEach((item) => {
            ScrollTrigger.create({
                trigger: item,
                start: 'top 70%',
                onEnter: () => item.classList.add('is-active'),
                onLeaveBack: () => item.classList.remove('is-active'),
            });
        });
    }

    // A soft light follows the cursor across the ambient background
    function cursorLight() {
        const light = document.querySelector('.ambient-cursor');
        if (!light) return () => { };
        const xTo = gsap.quickTo(light, 'x', { duration: 0.8, ease: 'power3' });
        const yTo = gsap.quickTo(light, 'y', { duration: 0.8, ease: 'power3' });
        let shown = false;
        const move = (e) => {
            if (!shown) {
                gsap.set(light, { x: e.clientX, y: e.clientY });
                gsap.to(light, { autoAlpha: 1, duration: 0.6 });
                shown = true;
            }
            xTo(e.clientX);
            yTo(e.clientY);
        };
        window.addEventListener('pointermove', move, { passive: true });
        return () => window.removeEventListener('pointermove', move);
    }

    // Cards lift and track the cursor (spotlight); project cards also tilt in 3D
    function cardPointer() {
        const offs = [];
        gsap.utils.toArray('.skill-item, .project-card, .edu-card').forEach((card) => {
            const isProject = card.classList.contains('project-card');
            const img = card.querySelector('.project-shot img');
            const rx = isProject ? gsap.quickTo(card, 'rotationX', { duration: 0.6, ease: 'power3' }) : null;
            const ry = isProject ? gsap.quickTo(card, 'rotationY', { duration: 0.6, ease: 'power3' }) : null;
            if (isProject) gsap.set(card, { transformPerspective: 1000 });

            const enter = () => {
                gsap.to(card, { y: -6, duration: 0.5, ease: 'power3.out', overwrite: 'auto' });
                if (img) gsap.to(img, { scale: 1.18, duration: 0.9, ease: 'power3.out', overwrite: 'auto' });
            };
            const move = (e) => {
                const r = card.getBoundingClientRect();
                const px = (e.clientX - r.left) / r.width;
                const py = (e.clientY - r.top) / r.height;
                card.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
                card.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
                if (rx) {
                    rx((0.5 - py) * 7);
                    ry((px - 0.5) * 9);
                }
            };
            const leave = () => {
                gsap.to(card, { y: 0, duration: 0.6, ease: 'power3.out', overwrite: 'auto' });
                if (rx) {
                    rx(0);
                    ry(0);
                }
                if (img) gsap.to(img, { scale: 1.12, duration: 0.9, ease: 'power3.out', overwrite: 'auto' });
            };
            card.addEventListener('pointerenter', enter);
            card.addEventListener('pointermove', move);
            card.addEventListener('pointerleave', leave);
            offs.push(() => {
                card.removeEventListener('pointerenter', enter);
                card.removeEventListener('pointermove', move);
                card.removeEventListener('pointerleave', leave);
            });
        });
        return () => offs.forEach((off) => off());
    }

    // Primary buttons lean toward the cursor
    function magnetic() {
        const offs = [];
        gsap.utils.toArray('.btn-primary:not(.btn-small)').forEach((btn) => {
            const xTo = gsap.quickTo(btn, 'x', { duration: 0.5, ease: 'power3' });
            const yTo = gsap.quickTo(btn, 'y', { duration: 0.5, ease: 'power3' });
            let r = null;
            const enter = () => { r = btn.getBoundingClientRect(); };
            const move = (e) => {
                if (!r) r = btn.getBoundingClientRect();
                xTo((e.clientX - r.left - r.width / 2) * 0.3);
                yTo((e.clientY - r.top - r.height / 2) * 0.4);
            };
            const leave = () => {
                r = null;
                xTo(0);
                yTo(0);
            };
            btn.addEventListener('pointerenter', enter);
            btn.addEventListener('pointermove', move);
            btn.addEventListener('pointerleave', leave);
            offs.push(() => {
                btn.removeEventListener('pointerenter', enter);
                btn.removeEventListener('pointermove', move);
                btn.removeEventListener('pointerleave', leave);
            });
        });
        return () => offs.forEach((off) => off());
    }

    function setupMotion() {
        const mm = gsap.matchMedia();
        const motionOk = '(prefers-reduced-motion: no-preference)';

        mm.add(motionOk, () => {
            root.classList.add('has-motion');
            heroIntro();
            heroPhaseWords();
            ambient();
            scrollProgress();
            const stopMarquee = marquee();
            headings();
            readingHighlight();
            reveals();
            urlDecode();
            aboutPhoto();
            projectShots();
            timeline();
            return () => {
                stopMarquee();
                root.classList.remove('has-motion');
            };
        });

        // pointer effects only where there is a real hover-capable pointer
        mm.add(`${motionOk} and (hover: hover) and (pointer: fine)`, () => {
            const offs = [cursorLight(), cardPointer(), magnetic(), letterRoll()];
            return () => offs.forEach((off) => off());
        });

        // web fonts change text metrics; re-measure trigger positions once they land
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ScrollTrigger.refresh());
    }

    /* ---------- Boot ---------- */
    const bind = () => {
        onHeader();
        if (!reduceMotion.matches) {
            render();
            window.addEventListener('scroll', onScroll, { passive: true });
        } else {
            // static hero: show everything
            for (const el of Object.values(phases)) {
                if (el) el.style.opacity = 1;
            }
        }
        window.addEventListener('scroll', onHeader, { passive: true });

        if (hasGsap) setupMotion();
        // no intro will play (no GSAP / reduced motion): drop the pre-hide now
        if (!hasGsap || reduceMotion.matches) root.classList.remove('motion-pending');
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bind);
    } else {
        bind();
    }
})();
