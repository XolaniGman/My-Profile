/* ============================================================================
   Ascend — a living Earth in deep space, behind the whole page
   One fixed full-viewport canvas: the real Earth, turning, with its night-side
   city lights, a drifting cloud deck that casts shadows, sun glint on the
   oceans and a thin blue atmosphere. Scroll walks a table of keyframes (see
   STATIONS), so every section gets its own framing and the globe sinks and
   swings through the hero on the way down.

   Plain WebGL1, no dependencies, one fullscreen quad, raytraced sphere. The
   surface comes from NASA imagery in assets/earth/ (public domain, NASA
   Earth Observatory / Visible Earth):
     earth-day     Blue Marble Next Generation, August 2004 (Reto Stöckli)
     earth-night   Black Marble 2016 (Earth at Night)
     earth-clouds  Blue Marble cloud cover
     earth-water   ocean/lake mask, from the GEBCO_08 bathymetry grid
   Phones get 2k maps and large screens 4k; the planet fades in once they are
   on the GPU, with the starfield showing in the meantime.
   The layer composites over the page background rather than replacing it, which
   is what lets each section dial the scene down to a whisper behind body copy.
   If WebGL is unavailable, or the maps fail to load, the hero falls back to the
   <video> (see index.html: its src is data-src so nothing downloads until we
   know the canvas is not going to run).
   ========================================================================== */
(() => {
    'use strict';

    const canvas = document.getElementById('ascend-canvas');
    if (!canvas) return;

    const root = document.documentElement;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const themeMeta = document.querySelector('meta[name="theme-color"]');

    // How fast the globe turns on its own axis, independent of scroll. Kept slow
    // on purpose: the planet is the room, not a spinning logo.
    const SPIN_RATE = 0.035;

    // The longitude that faces the camera when the page opens (radians, east
    // positive): southern Africa, home. The planet turns west from there.
    const START_LONGITUDE = 25 * Math.PI / 180;

    const gl = canvas.getContext('webgl', {
        // Alpha is what makes the backdrop work page-wide: the layer composites
        // over the page background, so a section can ask for 20% of the scene and
        // get the page showing through the rest.
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false
    });

    /* ---------- Fallback: hand the hero back to its <video> ---------- */
    const useVideo = () => {
        const video = document.getElementById('hero-video');
        if (!video) return;
        if (!video.getAttribute('src') && video.dataset.src) {
            video.setAttribute('src', video.dataset.src);
            if (video.dataset.poster) video.setAttribute('poster', video.dataset.poster);
            video.load();
        }
        video.style.display = '';
        canvas.style.display = 'none';
        root.classList.remove('has-ascend');
    };

    if (!gl) { useVideo(); return; }

    /* ---------------------------- Shaders ---------------------------------- */

    const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

    const FRAG = `
#extension GL_OES_standard_derivatives : enable
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2  uRes;
uniform float uTime;
uniform float uTheme;    // 0 = deep space, 1 = daylight
uniform vec4  uView;     // xyz = globe centre, w = roll
uniform vec3  uOrbit;    // x = spin offset, y = tilt, z = spin rate
uniform vec3  uFeat;     // cloud / city / star weights
uniform float uStrength; // how much of the scene this section is allowed
uniform float uReady;    // 0 until the maps are on the GPU, then fades to 1

uniform sampler2D uDay;    // Blue Marble surface colour, sRGB
uniform sampler2D uNight;  // Black Marble city lights
uniform sampler2D uClouds; // cloud cover
uniform sampler2D uWater;  // 1 over ocean and lakes, 0 over land

const float PI = 3.14159265359;

// Rayleigh optical depth of one straight-down pass through the air, per
// channel. Blue scatters roughly five times as hard as red, which is the whole
// story of the blue limb, the bluish haze over the oceans and the gold-to-red
// light along the terminator.
const vec3  RAYLEIGH    = vec3(0.050, 0.115, 0.290);
const float SUN_I       = 1.5;    // sunlight, in units the tone curve likes
const float ATM_I       = 0.24;  // how bright the sunlit air is
const float ATM_SCALE   = 0.012;  // falloff height of the limb glow (radius = 1)
const float CLOUD_DRIFT = 0.0007; // map widths per second, eastward
const float CLOUD_ALT   = 0.005;  // cloud-deck height used to place its shadows

/* -- hash + value noise (backdrop only: the planet itself is all maps) -- */
float hash31(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float vnoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
            mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
        mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
            mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
        f.z);
}

// Rotated between octaves so the nebula never lines up with the axes.
const mat3 M3 = mat3( 0.00,  0.80,  0.60,
                     -0.80,  0.36, -0.48,
                     -0.60, -0.48,  0.64);

float fbm2(vec3 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 2; i++) { s += a * vnoise(p); p = M3 * p * 2.11; a *= 0.5; }
    return s;
}

mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

/* -- deep space --------------------------------------------------------- */
vec3 starfield(vec3 rd) {
    vec3 col = vec3(0.0);
    for (int i = 0; i < 2; i++) {
        float sc = 110.0 + float(i) * 165.0;
        vec3 p = rd * sc;
        vec3 id = floor(p);
        vec3 f = fract(p) - 0.5;
        float h = hash31(id);
        float on = step(0.977, h);
        float b = smoothstep(0.17, 0.0, length(f)) * on;
        float tw = 0.6 + 0.4 * sin(uTime * 1.5 + h * 62.8);
        vec3 tint = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.9, 0.76), hash31(id + 7.3));
        col += tint * b * tw * (0.85 - float(i) * 0.34);
    }
    return col;
}

/* -- maps --------------------------------------------------------------- */
// Equirectangular lookup: longitude 0 on +z, east toward +x, north up, so the
// maps' Greenwich column faces the camera at zero spin.
vec2 sphereUV(vec3 n) {
    float u = atan(n.x, n.z) / (2.0 * PI) + 0.5;
    float v = 0.5 - asin(clamp(n.y, -1.0, 1.0)) / PI;
#ifdef GL_OES_standard_derivatives
    // u jumps from 1 back to 0 at the dateline, which makes the GPU pick the
    // smallest mip for that column and draws a seam. A copy of u that wraps on
    // the opposite meridian is continuous there; use whichever of the two is
    // smooth across this pixel (Tarini's trick). REPEAT wrapping does the rest.
    float u2 = fract(u + 0.5) - 0.5;
    u = fwidth(u) < fwidth(u2) - 0.001 ? u : u2;
#endif
    return vec2(u, v);
}

// Film-like shoulder (Narkowicz's ACES fit), then display gamma.
vec3 toDisplay(vec3 c) {
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return pow(c, vec3(1.0 / 2.2));
}

// Colour of sunlight once it has come down through the air at a given
// sun height: white overhead, gold low, red at the terminator. Half the
// physical reddening: seen from orbit at full strength, it washes a quarter of
// the disc yellow instead of drawing the thin sunset line along the terminator.
vec3 sunColour(float ndl) {
    float airmass = min(1.0 / max(ndl + 0.035, 0.03), 34.0);
    return exp(-RAYLEIGH * 0.5 * (airmass - 1.0));
}

void main() {
    vec2 uv = (gl_FragCoord.xy * 2.0 - uRes) / uRes.y;
    vec3 rd = normalize(vec3(uv, -1.9));

    /* --- scroll drives the fall: it sinks, swings, and comes closer ------ */
    // Framing is not computed here. ascend.js walks a station table in JS and
    // hands over an already-interpolated view, so the per-section compositions
    // live in one readable place and the shader stays branch-free.
    // uView packs (centreX, centreY, camZ, roll); the globe itself always sits
    // at z = 0 on its own axis and only the camera comes and goes.
    vec3  centre = vec3(uView.x, uView.y, 0.0);
    float camZ   = uView.z;
    float roll   = uView.w;
    float spin   = uTime * uOrbit.z + uOrbit.x;
    float tiltA  = uOrbit.y;
    // M = rotY(spin) * rotX(tiltA) * rotZ(roll), and its inverse is the same
    // chain reversed with the angles negated. Written out rather than calling
    // transpose(), which some GLSL ES 1.00 drivers do not expose.
    mat3 M    = rotY(spin) * rotX(tiltA) * rotZ(roll);
    mat3 MInv = rotZ(-roll) * rotX(-tiltA) * rotY(-spin);

    vec3 ro = vec3(0.0, 0.0, camZ);
    vec3 oc = MInv * (ro - centre);
    vec3 rdc = MInv * rd;

    // The sun is fixed in world space, high and to the right of the camera, so
    // the face you look at is in daylight and the night wraps the far limb.
    vec3 sunDir = normalize(vec3(0.55, 0.26, 0.79));
    vec3 sunL   = MInv * sunDir;

    /* --- ray vs. sphere ------------------------------------------------- */
    // Everything below is evaluated for every pixel, hit or not: texture
    // lookups need their screen-space derivatives, which are undefined inside
    // a branch. On a miss the surface point clamps to the limb under the ray,
    // which is exactly what the anti-aliased edge wants to blend toward.
    const float R = 1.0;
    float tca   = -dot(oc, rdc);
    vec3  pc    = oc + rdc * tca;               // closest approach to the centre
    float dPerp = length(pc);
    float tHit  = tca - sqrt(max(R * R - dPerp * dPerp, 0.0));
    vec3  nl    = normalize(oc + rdc * tHit);   // globe-local surface point
    vec3  nW    = M * nl;
    vec3  vW    = -rd;
    float ndl   = dot(nW, sunDir);
    float nv    = max(dot(nW, vW), 0.0);

    // One pixel's worth of world space at the limb, for a soft 1px edge.
    float px    = max(tca, 0.0) * 2.0 / (1.9 * uRes.y) + 1e-4;
    float cover = clamp((R - dPerp) / px + 0.5, 0.0, 1.0) * step(0.0, tca) * uReady;

    /* --- the maps ------------------------------------------------------- */
    vec2  tuv    = sphereUV(nl);
    vec3  albedo = pow(texture2D(uDay, tuv).rgb, vec3(2.2));
    float water  = texture2D(uWater, tuv).r;
    float lights = texture2D(uNight, tuv).r;

    // The cloud deck slides east over the ground. Its shadow on a given point
    // is cast by the cloud a little toward the sun, so step that way in map
    // space: further when the sun is low, nothing when it is overhead.
    vec2  cuv    = tuv - vec2(uTime * CLOUD_DRIFT, 0.0);
    vec3  east   = normalize(vec3(nl.z, 0.0, -nl.x) + vec3(1e-5, 0.0, 0.0));
    vec3  north  = cross(nl, east);
    float cosLat = max(length(nl.xz), 0.05);
    vec2  toSun  = vec2(dot(sunL, east) / (2.0 * PI * cosLat), -dot(sunL, north) / PI);
    vec2  shUV   = cuv + toSun * CLOUD_ALT / max(ndl, 0.2);
    float cloud  = smoothstep(0.10, 0.80, texture2D(uClouds, cuv).r) * uFeat.x;
    float shade  = smoothstep(0.10, 0.80, texture2D(uClouds, shUV).r) * uFeat.x;

    /* --- ground --------------------------------------------------------- */
    // Blue Marble paints every sea one flat navy placeholder; real deep water
    // is a touch bluer, and the air on top does the rest.
    albedo = mix(albedo, vec3(0.006, 0.020, 0.052), water);

    vec3  sunC = sunColour(ndl);
    float diff = max(ndl, 0.0);
    // Daylight theme: skylight fills the night side a little, so the disc
    // still reads as a globe against the pale sky instead of a black hole.
    vec3 col = albedo * (diff * sunC * SUN_I + mix(0.002, 0.16, uTheme));
    col *= 1.0 - shade * 0.6 * smoothstep(0.0, 0.1, ndl);

    // Sun glint: a tight hot spot plus the wider sheen of a wind-roughened sea,
    // stronger at grazing angles (Fresnel), and only where the sea is clear.
    vec3  hv    = normalize(sunDir + vW);
    float nh    = max(dot(nW, hv), 0.0);
    float fres  = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
    float glint = pow(nh, 900.0) * 7.0 + pow(nh, 90.0) * 0.55 + pow(nh, 12.0) * 0.03;
    col += sunC * SUN_I * glint * (0.35 + fres) * water * diff * (1.0 - cloud);

    // City lights, through civil twilight into full night. Squaring the map
    // keeps rural glow faint while the metros burn; the brightest cores run
    // whiter than the sodium-orange suburbs.
    float dark = 1.0 - smoothstep(-0.10, 0.07, ndl);
    float L    = lights * lights;
    vec3  lamp = mix(vec3(1.0, 0.52, 0.18), vec3(1.0, 0.82, 0.56), L);
    col += lamp * L * 2.2 * dark * (1.0 - cloud * 0.85)
         * uFeat.y * (1.0 - uTheme * 0.88);

    /* --- clouds --------------------------------------------------------- */
    // Cloud tops sit high enough to catch the sun a moment past the ground's
    // terminator, so their lighting is nudged a little into the night.
    float cDiff  = max(ndl + 0.05, 0.0);
    vec3  cloudC = vec3(0.92) * (cDiff * sunColour(ndl + 0.05) * SUN_I + mix(0.003, 0.20, uTheme));
    col = mix(col, cloudC, cloud);

    /* --- atmosphere ----------------------------------------------------- */
    // Air between the eye and the ground: thin looking straight down, thick
    // toward the limb. It dims what lies behind it and adds sunlit blue of its
    // own. The air stays lit a little past the ground's terminator, which is
    // the reddened twilight band you see from orbit.
    float viewAir = 1.0 / (nv + 0.11);
    vec3  T       = exp(-RAYLEIGH * viewAir);
    float airLit  = smoothstep(-0.20, 0.30, ndl);
    vec3  airC    = sunColour(max(ndl, -0.02) + 0.06);
    col = col * T + (1.0 - T) * airC * airLit * SUN_I * ATM_I;

    // Outside the disc: the limb glow. Optical depth through the shell falls
    // off with the height of the ray's closest approach, and matches the disc's
    // own limb at height zero so the two meet without a seam.
    vec3  limbN   = normalize(pc);
    float ndlL    = dot(limbN, sunL);
    float alt     = max(dPerp - R, 0.0);
    vec3  tauL    = RAYLEIGH * (1.0 / 0.11) * exp(-alt / ATM_SCALE);
    float limbLit = smoothstep(-0.25, 0.30, ndlL);
    vec3  glow    = (1.0 - exp(-tauL)) * sunColour(max(ndlL, -0.02) + 0.06) * limbLit * SUN_I * ATM_I;
    glow += vec3(0.10, 0.20, 0.42) * exp(-alt / (ATM_SCALE * 4.5)) * limbLit * 0.22;   // soft outer haze
    glow *= step(0.0, tca) * uReady;

    /* --- composite ------------------------------------------------------ */
    vec3 planet = toDisplay(col);
    vec3 halo   = toDisplay(glow);

    vec3 bg = vec3(0.010, 0.014, 0.026);
    float neb = fbm2(rd * 2.2 + vec3(11.0));
    bg += mix(vec3(0.020, 0.048, 0.086), vec3(0.052, 0.022, 0.082), neb) * smoothstep(0.34, 0.86, neb) * 0.95;
    bg += starfield(rd) * uFeat.z;
    bg = 1.0 - exp(-bg * 1.15);
    vec3 space = 1.0 - (1.0 - bg) * (1.0 - halo);      // screen the glow over space

    // Light theme: the void becomes a pale morning sky, and the atmosphere
    // reads as a blue bloom around the disc instead of a glow.
    vec3 skyDay = mix(vec3(0.975, 0.978, 0.972), vec3(0.855, 0.930, 0.930), smoothstep(-0.85, 0.65, rd.y));
    skyDay = mix(skyDay, vec3(0.56, 0.74, 0.95), clamp(dot(halo, vec3(0.30, 0.45, 0.25)) * 1.1, 0.0, 0.7));
    space = mix(space, skyDay, uTheme);

    col = mix(space, planet, cover);

    /* --- grade ---------------------------------------------------------- */
    col *= mix(mix(0.70, 0.88, uTheme), 1.0, smoothstep(1.55, 0.30, length(uv * vec2(0.92, 1.0))));

    // The backdrop is the page's bottom layer, so it composites over the page
    // background rather than replacing it: strength is how much of the scene a
    // given section is allowed. Full over the hero, a whisper behind copy.
    gl_FragColor = vec4(max(col, 0.0), uStrength);
}
`;

    /* ---------------------------- GL setup -------------------------------- */

    function compile(type, src) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
            console.warn('[ascend] shader failed:', gl.getShaderInfoLog(sh));
            gl.deleteShader(sh);
            return null;
        }
        return sh;
    }

    // fwidth() for the dateline fix in sphereUV. It has to be switched on
    // before the shader compiles; without it the shader still builds and the
    // seam just stays (a hairline in the mid-Pacific).
    gl.getExtension('OES_standard_derivatives');

    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) { useVideo(); return; }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.warn('[ascend] link failed:', gl.getProgramInfoLog(prog));
        useVideo();
        return;
    }
    gl.useProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uTheme = gl.getUniformLocation(prog, 'uTheme');
    const uView = gl.getUniformLocation(prog, 'uView');
    const uOrbit = gl.getUniformLocation(prog, 'uOrbit');
    const uFeat = gl.getUniformLocation(prog, 'uFeat');
    const uStrength = gl.getUniformLocation(prog, 'uStrength');
    const uReady = gl.getUniformLocation(prog, 'uReady');

    const video = document.getElementById('hero-video');
    if (video) video.style.display = 'none';   // the canvas owns the backdrop now
    root.classList.add('has-ascend');

    /* ---------------------------- Earth maps ------------------------------ */

    // Phones get the 2k set. A large screen draws the disc a thousand-plus
    // pixels across, where a 2k surface goes soft, so it gets the 4k day and
    // night maps; clouds and the water mask are soft by nature and stay 2k.
    const bigMaps = gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 4096
        && window.innerHeight * Math.min(window.devicePixelRatio || 1, 1.1) > 900;
    const mapRes = bigMaps ? '4k' : '2k';
    const MAPS = [
        { uniform: 'uDay', src: `assets/earth/earth-day-${mapRes}.jpg`, format: gl.RGB },
        { uniform: 'uNight', src: `assets/earth/earth-night-${mapRes}.jpg`, format: gl.LUMINANCE },
        { uniform: 'uClouds', src: 'assets/earth/earth-clouds-2k.jpg', format: gl.LUMINANCE },
        { uniform: 'uWater', src: 'assets/earth/earth-water-2k.png', format: gl.LUMINANCE }
    ];

    // Sharper ground toward the limb, where the maps are seen edge-on.
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic')
        || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');

    let mapsLeft = MAPS.length;
    let readyAt = -1;       // when the last map reached the GPU; the planet fades in from here
    let mapsFailed = false;

    // Without the maps there is no planet, only stars, so hand the hero back to
    // its video the same way a missing WebGL does. Only ever runs from a
    // promise callback, after the render loop below exists.
    const mapsFail = (err) => {
        if (mapsFailed) return;
        mapsFailed = true;
        console.warn('[ascend] earth maps failed to load:', err);
        stop();
        useVideo();
    };

    MAPS.forEach((map, unit) => {
        const tex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        // A 1px stand-in keeps the sampler complete until the real map lands
        // (uReady holds the planet hidden until then anyway).
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
        gl.uniform1i(gl.getUniformLocation(prog, map.uniform), unit);

        const img = new Image();
        new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = () => reject(new Error(`${map.src} did not load`));
            img.src = map.src;
        })
            // Decode off the main thread where the browser can, so the upload
            // below is a copy rather than a 4k JPEG decode mid-scroll.
            .then(() => (typeof img.decode === 'function' ? img.decode().catch(() => {}) : null))
            .then(() => {
                if (mapsFailed) return;
                gl.activeTexture(gl.TEXTURE0 + unit);
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);   // row 0 is the north pole
                gl.texImage2D(gl.TEXTURE_2D, 0, map.format, map.format, gl.UNSIGNED_BYTE, img);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);   // wraps the dateline
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                if (aniso) {
                    gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT,
                        Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
                }
                gl.generateMipmap(gl.TEXTURE_2D);
                if (--mapsLeft === 0) {
                    readyAt = performance.now();
                    if (reduceMotion.matches) still();   // no loop running to pick it up
                }
            })
            // texImage2D throws on a cross-origin or file:// image, so this also
            // covers opening index.html straight from disk.
            .catch(mapsFail);
    });

    /* --------------------------- Sizing ---------------------------------- */

    // The globe is soft and the void is empty, so the layer never needs full
    // device resolution: we target ~1.1 device pixels per CSS pixel and let the
    // browser scale up. The quality governor below trims it further if frames
    // start running long, so a weak GPU degrades instead of stuttering.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const qualityCeiling = Math.min(dpr, 1.1) / dpr;
    let quality = qualityCeiling;
    let cssW = 0, cssH = 0;

    function resize() {
        const w = canvas.clientWidth || window.innerWidth;
        const h = canvas.clientHeight || window.innerHeight;
        if (!w || !h) return;
        const rw = Math.max(2, Math.round(w * quality));
        const rh = Math.max(2, Math.round(h * quality));
        if (rw === canvas.width && rh === canvas.height && w === cssW && h === cssH) return;
        canvas.width = rw;
        canvas.height = rh;
        cssW = w;
        cssH = h;
        gl.viewport(0, 0, rw, rh);
    }

    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(resize).observe(canvas);
        // The project filter and the reveal animations change how tall the page
        // is, which moves every anchor below them. Re-measure when it happens
        // rather than on a timer.
        let lastHeight = 0;
        new ResizeObserver(() => {
            const h = document.body.offsetHeight;
            if (h === lastHeight) return;
            lastHeight = h;
    measure();

            onScroll();
        }).observe(document.body);
    }
    window.addEventListener('resize', () => { resize(); measure(); onScroll(); }, { passive: true });
    window.addEventListener('orientationchange', () => { resize(); measure(); onScroll(); }, { passive: true });
    resize();

    /* ------------------ The journey: one station per section --------------- */

    /* Each keyframe below is a framing of the same globe, anchored to a point
       in the page. `at` is where in its element the keyframe sits: 0 is the top,
       'end' is the point the hero's sticky frame releases. The hero gets two —
       the top of the fall and the bottom — so the sinking, swinging hero beat
       survives, and the other sections get one apiece.

       cx/cy move the globe in world units (radius 1, camera on +z looking at the
       origin), camZ is how close the camera sits, spin is a fixed rotation
       offset so each section shows a different face, tilt/roll lean it,
       strength is how much of the scene that section is allowed (full over the
       hero, a whisper behind body copy), and feat weights the cloud deck, the
       city lights and the stars. */
    const STATIONS = [
        // hero, top of the fall: the room as you land on it
        { id: 'hero-section', at: 0, strength: 1.00, cx: 0.10, cy: 0.20, camZ: 3.30, spin: 0.00, tilt: -0.18, roll: 0.00, feat: [1.00, 1.00, 1.00] },
        // hero, sticky released: sunk, swung right, and closest
        { id: 'hero-section', at: 'end', strength: 1.00, cx: 0.70, cy: -1.25, camZ: 2.60, spin: 1.15, tilt: 0.16, roll: 0.00, feat: [1.00, 1.00, 1.00] },
        // about: pulled back and high right, so it reads as depth not subject
        { id: 'about', at: 0, strength: 0.22, cx: 0.95, cy: -0.45, camZ: 2.85, spin: 2.30, tilt: 0.16, roll: -0.10, feat: [0.90, 0.90, 1.00] },
        // skills: planet swung left, thinner cloud so the ground shows through
        { id: 'skills', at: 0, strength: 0.26, cx: -0.90, cy: -0.60, camZ: 2.55, spin: 3.45, tilt: -0.22, roll: 0.12, feat: [0.70, 0.70, 0.70] },
        // projects: broadside and low, the work sits in front of a wide world
        { id: 'projects', at: 0, strength: 0.22, cx: 0.10, cy: -1.05, camZ: 2.30, spin: 4.60, tilt: 0.28, roll: -0.06, feat: [1.00, 0.85, 0.80] },
        // education: smaller and high left, quietest of all — densest copy
        { id: 'education', at: 0, strength: 0.19, cx: -1.05, cy: 0.40, camZ: 3.15, spin: 5.75, tilt: 0.12, roll: 0.14, feat: [0.60, 0.60, 1.00] },
        // experience: the night side, city lights carried forward
        { id: 'experience', at: 0, strength: 0.25, cx: 0.85, cy: 0.05, camZ: 2.75, spin: 6.90, tilt: -0.26, roll: -0.12, feat: [0.60, 1.00, 0.90] },
        // contact: dawn at the end of the fall, sinking out of frame
        { id: 'contact', at: 0, strength: 0.28, cx: 0.05, cy: -1.30, camZ: 2.40, spin: 8.05, tilt: 0.22, roll: 0.08, feat: [0.85, 0.75, 0.95] }
    ];

    const stationEls = STATIONS.map((s) => ({ s, el: document.getElementById(s.id) }))
        .filter((e) => e.el);
    const lastStation = Math.max(0, stationEls.length - 1);

    // Written every frame into a flat object so the draw call can hand it
    // straight to the uniforms without allocating.
    const view = { cx: 0, cy: 0, camZ: 3.3, spin: 0, tilt: 0, roll: 0, strength: 1, f0: 1, f1: 1, f2: 1 };

    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

    /* ---------------------- Scroll, theme, visibility --------------------- */

    // Keyframes are anchored to document offsets. Measuring them on every scroll
    // event would force a layout read per frame, so they are cached and only
    // re-measured when the document can actually have changed shape.
    let anchors = [];

    function measure() {
        const vh = window.innerHeight;
        const sy = window.scrollY;
        anchors = stationEls.map(({ s, el }) => {
            const top = el.getBoundingClientRect().top + sy;
            const span = s.at === 'end'
                ? Math.max(1, el.offsetHeight - vh)
                : s.at * el.offsetHeight;
            return top + span;
        });
    }

    // The station coordinate: whole numbers are keyframes, fractions are the
    // morph between two of them.
    function readScroll() {
        if (anchors.length < 2) return 0;
        const y = window.scrollY;
        let s = 0;
        for (let i = 0; i < anchors.length - 1; i++) {
            if (y < anchors[i]) break;
            const a = anchors[i], b = anchors[i + 1];
            s = b > a ? i + clamp01((y - a) / (b - a)) : i + 1;
        }
        return Math.max(0, Math.min(lastStation, s));
    }

    function sampleStations(s) {
        const i = Math.max(0, Math.min(lastStation - 1, Math.floor(s)));
        const j = Math.min(lastStation, i + 1);
        const t = clamp01(s - i);
        const e = t * t * (3 - 2 * t);          // smoothstep: no visible corner
        const a = stationEls[i].s, b = stationEls[j].s;
        view.cx = lerp(a.cx, b.cx, e);
        view.cy = lerp(a.cy, b.cy, e);
        view.camZ = lerp(a.camZ, b.camZ, e);
        view.spin = lerp(a.spin, b.spin, e);
        view.tilt = lerp(a.tilt, b.tilt, e);
        view.roll = lerp(a.roll, b.roll, e);
        view.strength = lerp(a.strength, b.strength, e);
        view.f0 = lerp(a.feat[0], b.feat[0], e);
        view.f1 = lerp(a.feat[1], b.feat[1], e);
        view.f2 = lerp(a.feat[2], b.feat[2], e);
    }

    measure();

    // Scroll is sampled once per frame instead of per scroll event, and the
    // value is progress-locked (no easing) so the planet never lags the page.
    let progress = 0;
    const onScroll = () => { progress = readScroll(); sampleStations(progress); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    const onTheme = () => {
        if (themeMeta) themeMeta.content = root.dataset.theme === 'light' ? '#f7f5f0' : '#08090d';
    };
    onTheme();

    // The running loop re-reads the theme every frame; a still frame has to be
    // repainted by hand.
    if (typeof MutationObserver === 'function') {
        new MutationObserver(() => {
            onTheme();
            if (reduceMotion.matches) still();
        }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    }

    // No visibility observer any more: the layer is fixed to the viewport, so
    // it is on screen for the whole page by definition. Only a hidden tab
    // (backgrounded phone, switched tab) is worth pausing for.

    /* --------------------------- Render loop ------------------------------ */

    let raf = 0;
    let last = performance.now();
    let clock = 0;
    let frameAvg = 16;
    let settle = 0;

    function draw(now) {
        const dt = Math.min(64, now - last);
        last = now;

        // Adaptive resolution: nudge quality toward whatever holds ~60fps.
        frameAvg += (dt - frameAvg) * 0.08;
        if (++settle > 45) {
            if (frameAvg > 26 && quality > 0.4) {
                quality = Math.max(0.4, quality - 0.12);
                settle = 0;
                resize();
            } else if (frameAvg < 13 && quality < qualityCeiling) {
                quality = Math.min(qualityCeiling, quality + 0.08);
                settle = 0;
                resize();
            }
        }

        if (!document.hidden) clock += dt / 1000;
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform1f(uTime, clock);
        gl.uniform1f(uTheme, root.dataset.theme === 'light' ? 1 : 0);
        gl.uniform4f(uView, view.cx, view.cy, view.camZ, view.roll);
        gl.uniform3f(uOrbit, view.spin - START_LONGITUDE, view.tilt, SPIN_RATE);
        gl.uniform3f(uFeat, view.f0, view.f1, view.f2);
        gl.uniform1f(uStrength, view.strength);
        // The planet eases in over ~1.4s once its maps land; a still frame
        // (reduced motion) just shows it.
        const fade = readyAt < 0 ? 0 : reduceMotion.matches ? 1 : clamp01((now - readyAt) / 1400);
        gl.uniform1f(uReady, fade * fade * (3 - 2 * fade));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function loop(now) {
        raf = requestAnimationFrame(loop);
        if (document.hidden) return;
        draw(now);
    }

    function start() {
        if (raf || mapsFailed) return;
        last = performance.now();
        raf = requestAnimationFrame(loop);
    }

    function stop() {
        if (!raf) return;
        cancelAnimationFrame(raf);
        raf = 0;
    }

    // Reduced motion: one still frame, no drift and no scroll response. The
    // backdrop stays, it just stops moving.
    function still() {
        onScroll();
        stop();
        draw(performance.now());
    }

    const sync = () => (reduceMotion.matches ? still() : start());
    if (typeof reduceMotion.addEventListener === 'function') {
        reduceMotion.addEventListener('change', sync);
    }
    sync();

    // A context can be lost (GPU reset, tab backgrounding on some drivers).
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); });
    canvas.addEventListener('webglcontextrestored', () => { resize(); start(); });
})();
