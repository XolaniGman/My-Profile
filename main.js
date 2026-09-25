/* ============================================================================
   Xolani Mchunu — portfolio
   - 400vh sticky hero: three scroll-locked typography phases (rAF, transition:none)
   - quiet nav: scrolled state + accessible mobile menu
   - project tag filter with aria state and live result count
   ========================================================================== */
(() => {
    'use strict';

    /* ---------- Hero: progress-locked typography ---------- */
    const hero = document.getElementById('hero-section');
    const phases = {
        0: document.getElementById('phase-0'),
        1: document.getElementById('phase-1'),
        2: document.getElementById('phase-2'),
    };
    const ctas = document.getElementById('phase-0-ctas');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const clamp01 = (v) => Math.max(0, Math.min(1, v));

    // enter/exit are viewport-vh fractions of the 400vh scroll distance
    const model = {
        0: { enter: [-0.14, 0.16], exit: [0.2, 0.42] }, // fully visible before any scroll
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

            for (const card of cards) {
                const tags = (card.dataset.tags || '').split(/\s+/).filter(Boolean);
                const show = filter === 'all' || tags.includes(filter);
                card.classList.toggle('is-hidden', !show);
            }
            updateStatus();
        });
        updateStatus();
    }

    /* ---------- Footer year ---------- */
    const yr = document.getElementById('year');
    if (yr) yr.textContent = String(new Date().getFullYear());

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
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bind);
    } else {
        bind();
    }
})();