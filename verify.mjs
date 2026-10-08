/* Build/launch audit for the portfolio. Run: node verify.mjs */

const base = 'http://localhost:3000/';
const html = await (await fetch(base)).text();

const issues = [];
const notes = [];

// --- 1. every local asset referenced by the page must resolve ---
const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
const local = [...new Set(refs.filter((r) => !/^(https?:|mailto:|tel:|#)/.test(r)))];

console.log('--- local asset status ---');
for (const r of local) {
    const res = await fetch(base + r.replace(/^\//, ''));
    const size = res.headers.get('content-length');
    const line = `${res.status}  ${r}${size ? `  (${size} bytes)` : ''}`;
    console.log('  ' + line);
    if (!res.ok) issues.push(`Broken local ref: ${r} -> ${res.status}`);
}

// --- 2. every external link (og:image uses absolute URL too) ---
const externals = [...new Set(refs.filter((r) => /^https?:/.test(r)))];
console.log('--- external link status ---');
for (const u of externals) {
    if (u.includes('cdn.tailwindcss.com') || u.includes('fonts.googleapis')) {
        console.log(`  SKIP  ${u}`);
        continue;
    }
    if (u.includes('fonts.gstatic.com')) {
        console.log(`  SKIP  ${u} (preconnect origin)`);
        continue;
    }
    if (u.includes('xolaniwebpage.netlify.app')) {
        console.log(`  PROD  ${u} (canonical/OG URL — only resolves after deploy)`);
        continue;
    }
    try {
        const res = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
        console.log(`  ${res.status}  ${u}`);
        if (!res.ok) issues.push(`External link ${u} -> ${res.status}`);
    } catch (e) {
        console.log(`  FAIL  ${u} (${e.message})`);
        issues.push(`External link unreachable: ${u}`);
    }
}

// --- 3. SEO / social tags ---
console.log('--- required head tags ---');
const required = [
    '<meta name="description"',
    'property="og:title"',
    'property="og:description"',
    'property="og:image"',
    'property="og:url"',
    'name="twitter:card"',
    'rel="canonical"',
    'rel="icon"',
];
for (const tag of required) {
    const ok = html.includes(tag);
    console.log(`  ${ok ? 'OK  ' : 'MISS'} ${tag}`);
    if (!ok) issues.push(`Missing head tag: ${tag}`);
}

// --- 4. every <img> needs descriptive, non-filename alt text ---
console.log('--- img alt audit ---');
const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
let altProblems = 0;
for (const tag of imgs) {
    const altM = tag.match(/\balt="([^"]*)"/);
    const srcM = tag.match(/\bsrc="([^"]*)"/);
    const src = srcM ? srcM[1] : '(no src)';
    if (!altM) {
        console.log(`  NO ALT    ${src}`);
        issues.push(`<img> missing alt: ${src}`);
        altProblems++;
        continue;
    }
    const alt = altM[1].trim();
    const looksLikeFilename = /\.(png|jpe?g|webp|gif|svg)$/i.test(alt) || /\(\d+\)/.test(alt);
    if (!alt) {
        console.log(`  EMPTY ALT ${src}`);
        issues.push(`<img> empty alt: ${src}`);
        altProblems++;
    } else if (looksLikeFilename) {
        console.log(`  FILENAME  ${src} alt="${alt}"`);
        issues.push(`<img> alt looks like a filename: ${src}`);
        altProblems++;
    }
}
console.log(`  ${imgs.length} images checked, ${altProblems} problem(s)`);

// --- 5. no placeholder links ---
console.log('--- placeholder / dead links ---');
const hashLinks = [...html.matchAll(/href="#"/g)];
const phpRefs = [...html.matchAll(/href="[^"]*\.php"/g)];
console.log(`  href="#" occurrences: ${hashLinks.length}`);
console.log(`  .php references: ${phpRefs.length}`);
if (hashLinks.length) issues.push(`${hashLinks.length} placeholder href="#" remain`);
if (phpRefs.length) issues.push(`${phpRefs.length} .php reference(s) remain`);

// --- 6. copy / positioning checks ---
console.log('--- copy checks ---');
const copyChecks = [
    ['Full-Stack Developer (.NET, React, Firebase)', 'hero tagline (req 2.1)'],
    ['In progress', 'DUT education status (req 2.3)'],
    ['Study Compass', 'recent project (req 2.4)'],
    ['SmartShopper AI', 'recent project (req 2.4)'],
    ['MBASANE', 'recent project (req 2.4)'],
    ['Go4toro', 'recent project (req 2.4)'],
    ['Varsity Genie', 'attribution (req 2.4)'],
    ['Xolani_Mchunu_CV.pdf', 'Download CV target (req 3)'],
    ['hero-scroll', '400vh sticky hero scaffold'],
];
for (const [needle, label] of copyChecks) {
    const ok = html.includes(needle);
    console.log(`  ${ok ? 'OK  ' : 'MISS'} ${label}`);
    if (!ok) issues.push(`Missing: ${label} ("${needle}")`);
}

const banned = ['Front-End Developer', 'front-end Developer', 'Back_End Developer',
    'amaizing', 'appriciate', 'Refferences', 'desinge', 'managment'];
for (const b of banned) {
    if (html.toLowerCase().includes(b.toLowerCase())) issues.push(`Stale copy still present: "${b}"`);
}

// --- 6b. hero must have an animated background video (re-requested) ---
console.log('--- hero background media ---');
const heroVideoTag = /<video\b/i.test(html);
const heroVideoRef = /hero\.mp4/.test(html);
const heroPoster = /poster="[^"]*hero-poster\.jpg"/.test(html);
const heroVideoCases = {
    autoplay: /<video[^>]*\bautoplay\b/i.test(html),
    muted: /<video[^>]*\bmuted\b/i.test(html),
    playsinline: /<video[^>]*\bplaysinline\b/i.test(html),
};
// The clip is dark → lights on; looping would hard-cut back to black, so it must play once.
const heroVideoLoops = /<video[^>]*\bloop\b/i.test(html);
console.log(`  <video> tag present: ${heroVideoTag}`);
console.log(`  hero.mp4 referenced: ${heroVideoRef}`);
console.log(`  poster (hero-poster.jpg): ${heroPoster}`);
console.log(`  autoplay/muted/playsinline: ` +
    `${heroVideoCases.autoplay}/${heroVideoCases.muted}/${heroVideoCases.playsinline}`);
console.log(`  plays once (no loop): ${!heroVideoLoops}`);
for (const [k, ok] of Object.entries(heroVideoCases)) {
    if (!ok) issues.push(`Hero video missing ${k} attribute`);
}
if (heroVideoLoops) issues.push('Hero video should not loop (would cut from lit back to dark)');
if (!heroVideoTag) issues.push('Hero <video> tag missing');
if (!heroVideoRef) issues.push('Hero does not reference hero.mp4');
if (!heroPoster) issues.push('Hero video missing poster (hero-poster.jpg)');

// --- 7. link correctness (req 3) ---
console.log('--- project link assertions ---');
const assertions = [
    ['href="https://mbasanebursaries.netlify.app/"', 'MBASANE canonical demo'],
    ['href="https://mbasane.netlify.app/"', 'MBASANE old URL should be GONE'],
    ['href="https://banithoba.netlify.app/"', 'Banithoba dead demo should be GONE'],
    ['href="https://www.go4toro.co.za/"', 'Go4toro dead demo should be GONE'],
    ['href="https://obengalo-ogranic.surgre.sh/"', 'Obendalo dead demo should be GONE'],
];
for (const [needle, label] of assertions) {
    const present = html.includes(needle);
    const shouldExist = !label.includes('GONE');
    const ok = present === shouldExist;
    console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${label}`);
    if (!ok) issues.push(label);
}

// duplicate-link check: three projects must not share one demo URL
const demoHrefs = [...html.matchAll(/class="btn btn-small btn-primary" href="([^"]+)"/g)].map((m) => m[1]);
const dupes = demoHrefs.filter((u, i) => demoHrefs.indexOf(u) !== i);
console.log(`  ${demoHrefs.length} live-demo buttons, duplicate URLs: ${dupes.length ? dupes.join(', ') : 'none'}`);
if (dupes.length) issues.push(`Duplicate live demo URLs: ${dupes.join(', ')}`);

// every GitHub button must be a real repo URL, never '#'
const ghHrefs = [...html.matchAll(/href="(https:\/\/github\.com\/[^"]+)"/g)].map((m) => m[1]);
console.log(`  ${ghHrefs.length} GitHub links`);
for (const g of ghHrefs) console.log(`     ${g}`);

console.log('\n================ RESULT ================');
if (issues.length === 0) {
    console.log('PASS — no issues found.');
} else {
    console.log(`${issues.length} issue(s):`);
    issues.forEach((i) => console.log('  ✗ ' + i));
}
