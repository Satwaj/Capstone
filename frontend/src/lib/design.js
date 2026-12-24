/** Fonts, palettes and colour maths for the Design Studio. Everything here runs in the browser: no AI, no tokens. */

export const colourRoles = [
  { key: "page", label: "Page" },
  { key: "surface", label: "Cards" },
  { key: "ink", label: "Text" },
  { key: "muted", label: "Soft text" },
  { key: "line", label: "Lines" },
  { key: "accent", label: "Accent" },
];

const palette = (name, page, surface, ink, muted, line, accent) => ({ name, page, surface, ink, muted, line, accent });

export const palettes = [
  palette("Stone", "#fafaf9", "#ffffff", "#1c1917", "#57534e", "#d6d3d1", "#1c1917"),
  palette("Herb garden", "#f4f1e8", "#fbf9f3", "#1f2a1c", "#46533f", "#cfcdbf", "#2f4a26"),
  palette("Harbour", "#eef3f5", "#ffffff", "#0f2530", "#42606d", "#c3d2d8", "#0b6280"),
  palette("Tomato", "#fff8f3", "#ffffff", "#2b1410", "#6f4a40", "#ecd5c8", "#c4321c"),
  palette("Marigold", "#fffbeb", "#ffffff", "#292211", "#665630", "#eadfb8", "#f5b301"),
  palette("Blueprint", "#f3f6ff", "#ffffff", "#101c3d", "#4a5678", "#ccd5ee", "#1d4ed8"),
  palette("Rosewood", "#fbf1f1", "#ffffff", "#3a1220", "#77485a", "#e8ccd2", "#9f1d45"),
  palette("Lagoon", "#ecfaf6", "#ffffff", "#0d2f2a", "#3f655e", "#bfe0d7", "#0c7a69"),
  palette("Newsprint", "#ffffff", "#f5f5f5", "#0a0a0a", "#525252", "#d4d4d4", "#e11d1d"),
  palette("Clay", "#f3e9e0", "#fbf5ef", "#33221a", "#6d5344", "#d8c4b4", "#a4492a"),
  palette("Citrus", "#f8fbe7", "#ffffff", "#1f2608", "#566026", "#dbe3b0", "#a3c400"),
  palette("Orchid", "#faf5fc", "#ffffff", "#2a1533", "#674d73", "#e0cfe8", "#86198f"),
  palette("Midnight", "#0b1120", "#151d30", "#eef2fb", "#a2aec6", "#2b3650", "#60a5fa"),
  palette("Espresso", "#191210", "#251b18", "#f7ede4", "#bda698", "#40302a", "#f0a35e"),
  palette("Terminal", "#0a0f0c", "#121a15", "#e3f5e9", "#94b3a0", "#25352b", "#4ade80"),
  palette("Carbon", "#101010", "#1b1b1b", "#f5f5f5", "#a8a8a8", "#333333", "#ff5a36"),
  palette("Velvet", "#1c0f16", "#2a1822", "#fbe9f0", "#c49fb0", "#472c3a", "#ff7aa8"),
  palette("Deep sea", "#04191f", "#0a262e", "#e0f7fa", "#8fb8c0", "#1b414b", "#2dd4bf"),
];

const font = (family, kind, fallback = "sans-serif") => ({ family, kind, fallback });

export const fonts = [
  font("Inter", "Clean"), font("DM Sans", "Clean"), font("Manrope", "Clean"), font("Figtree", "Clean"),
  font("Work Sans", "Clean"), font("Outfit", "Clean"), font("Public Sans", "Clean"), font("Hind", "Clean"),
  font("Bricolage Grotesque", "Character"), font("Space Grotesk", "Character"), font("Syne", "Character"),
  font("Unbounded", "Character"), font("Archivo", "Character"), font("Familjen Grotesk", "Character"),
  font("Fraunces", "Serif", "serif"), font("Playfair Display", "Serif", "serif"), font("Lora", "Serif", "serif"),
  font("Newsreader", "Serif", "serif"), font("Cormorant", "Serif", "serif"), font("Bitter", "Serif", "serif"),
  font("Young Serif", "Serif", "serif"), font("Instrument Serif", "Serif", "serif"),
  font("Baloo 2", "Playful"), font("Fredoka", "Playful"), font("Caveat", "Playful", "cursive"),
  font("Anton", "Poster"), font("Bebas Neue", "Poster"), font("Oswald", "Poster"),
  font("JetBrains Mono", "Mono", "monospace"), font("IBM Plex Mono", "Mono", "monospace"),
];

// Google returns an error for weights a family does not have, so these are asked for without any.
const SINGLE_WEIGHT = new Set(["Young Serif", "Instrument Serif", "Anton", "Bebas Neue"]);

export const pairs = [
  ["Bricolage Grotesque", "Inter"], ["Fraunces", "Figtree"], ["Syne", "DM Sans"], ["Playfair Display", "Work Sans"],
  ["Instrument Serif", "Manrope"], ["Space Grotesk", "IBM Plex Mono"], ["Anton", "Public Sans"], ["Fredoka", "Figtree"],
  ["Young Serif", "Outfit"], ["Unbounded", "Manrope"], ["Newsreader", "Newsreader"], ["Baloo 2", "Hind"],
].map(([display, body]) => ({ display, body }));

export const effects = [
  { key: "smoothScroll", label: "Smooth scrolling", hint: "Scrolling glides instead of jumping" },
  { key: "revealSections", label: "Sections fade in", hint: "Each section arrives as you reach it" },
  { key: "animateHeadings", label: "Headings rise word by word", hint: "Main headings animate once" },
  { key: "progressBar", label: "Reading progress bar", hint: "A thin line across the top" },
];

export const effectIdeas = [
  { name: "Marquee", hint: "An endless moving strip", prompt: "Add one Marquee strip with short, relevant phrases where it suits the page best." },
  { name: "Staggered list", hint: "Items arrive one by one", prompt: "Use the Stagger effect on the main list or grid of this page." },
  { name: "Counting numbers", hint: "Figures count up", prompt: "Use CountUp on the numbers already shown on this page." },
  { name: "3D tilt cards", hint: "Cards lean to the pointer", prompt: "Wrap the main cards on this page in the Tilt effect." },
  { name: "Magnetic button", hint: "Button pulls to the pointer", prompt: "Wrap the main call to action button in the Magnetic effect." },
  { name: "Parallax", hint: "Layers move at different speeds", prompt: "Use Parallax on one image or decorative element on this page." },
];

/* ── Colour maths ──────────────────────────────────────────────────────── */

const toLinear = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const fromLinear = (value) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);
const channels = (hex) => [1, 3, 5].map((start) => toLinear(parseInt(hex.slice(start, start + 2), 16) / 255));

/** OKLab matches how eyes see colour, so halfway between blue and yellow is not a dull grey-brown. */
function toOklab(hex) {
  const [r, g, b] = channels(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${rgb.map((value) => Math.round(Math.min(1, Math.max(0, fromLinear(Math.max(0, value)))) * 255).toString(16).padStart(2, "0")).join("")}`;
}

export function mixColours(first, second, amount) {
  const [a, b] = [toOklab(first), toOklab(second)];
  return fromOklab(a.map((value, index) => value + (b[index] - value) * amount));
}

export function contrast(first, second) {
  const [a, b] = [first, second].map((hex) => {
    const [r, g, bl] = channels(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  });
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export const coloursOf = (source) => Object.fromEntries(colourRoles.map(({ key }) => [key, source[key]]));

/** Whichever of the text and page colours reads better on the accent, or plain black or white. */
export function onAccent(colours) {
  return [colours.page, colours.ink, "#ffffff", "#000000"].reduce((best, next) =>
    contrast(best, colours.accent) >= 4.5 || contrast(best, colours.accent) >= contrast(next, colours.accent) ? best : next);
}

/** Moves a colour towards black or white until it can be read on the background. */
export function readable(colour, background, target = 4.5) {
  if (contrast(colour, background) >= target) return colour;
  const end = contrast("#000000", background) > contrast("#ffffff", background) ? "#000000" : "#ffffff";
  for (let amount = 0.05; amount < 1; amount += 0.05) {
    const next = mixColours(colour, end, amount);
    if (contrast(next, background) >= target) return next;
  }
  return end;
}

const isDark = (palette) => contrast(palette.page, "#ffffff") > contrast(palette.page, "#000000");

/**
 * Blends two palettes. A light and a dark palette would meet in a muddy grey, so in that case
 * the result keeps the lightness of whichever side is stronger and blends only the hues.
 */
export function mixPalettes(first, second, amount) {
  const opposite = isDark(first) !== isDark(second);
  const base = amount < 0.5 ? first : second;
  const mixed = Object.fromEntries(colourRoles.map(({ key }) => {
    const colour = mixColours(first[key], second[key], amount);
    if (!opposite || key === "accent") return [key, colour];
    const [, a, b] = toOklab(colour);
    return [key, fromOklab([toOklab(base[key])[0], a, b])];
  }));
  return repair(mixed);
}

/** A whole palette from one colour: every other colour is a quiet tint or shade of the same hue. */
export function paletteFrom(hex, dark = false) {
  const [, a, b] = toOklab(hex);
  const chroma = Math.hypot(a, b) || 1;
  const shade = (lightness, strength) => {
    const amount = Math.min(strength, chroma) / chroma;
    return fromOklab([lightness, a * amount, b * amount]);
  };
  const colours = dark
    ? { page: shade(0.17, 0.02), surface: shade(0.225, 0.025), ink: shade(0.96, 0.01), muted: shade(0.76, 0.03), line: shade(0.34, 0.03) }
    : { page: shade(0.978, 0.012), surface: shade(0.995, 0.003), ink: shade(0.22, 0.035), muted: shade(0.45, 0.04), line: shade(0.87, 0.025) };
  return repair({ ...colours, accent: hex });
}

export function repair(colours) {
  const onBoth = (colour, target) => readable(readable(colour, colours.page, target), colours.surface, target);
  return { ...colours, ink: onBoth(colours.ink, 7), muted: onBoth(colours.muted, 4.5), accent: readable(colours.accent, colours.page, 1.8) };
}

export function problems(colours) {
  const list = [];
  if (Math.min(contrast(colours.ink, colours.page), contrast(colours.ink, colours.surface)) < 4.5) list.push("Text is hard to read");
  if (Math.min(contrast(colours.muted, colours.page), contrast(colours.muted, colours.surface)) < 4.5) list.push("Soft text is hard to read");
  if (contrast(colours.accent, colours.page) < 1.5) list.push("The accent barely shows against the page");
  return list;
}

/* ── Files the studio writes ───────────────────────────────────────────── */

const fallbackOf = (family) => fonts.find((item) => item.family === family)?.fallback || "sans-serif";
export const fontStack = (family) => `"${family}", ${fallbackOf(family) === "sans-serif" ? "system-ui, sans-serif" : fallbackOf(family)}`;

/** Fonts the user added: `{ family, single }` from Google, or `{ family, file }` uploaded to the project. */
const customFont = (design, family) => design.custom?.find((item) => item.family === family);

const familyParam = (family, single) => `family=${family.replace(/ /g, "+")}${single ? "" : ":wght@400;500;600;700"}`;

export function fontsUrl(design) {
  const used = [...new Set([design.display, design.body])].filter((family) => !customFont(design, family)?.file);
  // Every font was uploaded, so there is nothing to ask Google for.
  if (used.length === 0) return "data:text/css,";
  const params = used.map((family) => familyParam(family, customFont(design, family)?.single ?? SINGLE_WEIGHT.has(family)));
  return `https://fonts.googleapis.com/css2?${params.join("&")}&display=swap`;
}

/** Checks a Google Fonts name, trying four weights first and then the single one it may have. */
export async function findGoogleFont(name, request = fetch) {
  const family = name.trim().replace(/\s+/g, " ");
  if (!/^[A-Za-z0-9 ]{2,60}$/.test(family)) throw new Error("Type the name as it appears on Google Fonts, such as Playfair Display.");
  // Google is strict about capitals, so "lobster" is also tried as "Lobster".
  const titleCase = family.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  for (const spelling of new Set([family, titleCase])) {
    for (const single of [false, true]) {
      const response = await request(`https://fonts.googleapis.com/css2?${familyParam(spelling, single)}`).catch(() => {
        throw new Error("Could not reach Google Fonts. Check your connection.");
      });
      if (response.ok) return { family: spelling, single };
    }
  }
  throw new Error(`Google Fonts has no font called “${family}”. Check the spelling, including capital letters.`);
}

const MAX_FONT_BYTES = 1.5 * 1024 * 1024;

/** Recognises a font by its first bytes, because a file name can say anything. */
export function readFontFile(name, buffer) {
  if (buffer.byteLength > MAX_FONT_BYTES) throw new Error("That font is larger than 1.5 MB. Use a WOFF2 version, which is much smaller.");
  const signature = String.fromCharCode(...new Uint8Array(buffer.slice(0, 4)));
  const type = { wOF2: "woff2", wOFF: "woff", OTTO: "otf", "\0\x01\0\0": "ttf", true: "ttf" }[signature];
  if (!type) throw new Error("That is not a font file. Use WOFF2, WOFF, TTF or OTF.");
  const family = name.replace(/\.\w+$/, "").replace(/[^A-Za-z0-9]+/g, " ").trim().slice(0, 60) || "My font";
  return { family, file: `${family.toLowerCase().replace(/ /g, "-")}.${type}` };
}

const fontFace = ({ family, file }) =>
  `@font-face {\n  font-family: "${family}";\n  src: url("./fonts/${file}");\n  font-weight: 100 900;\n  font-display: swap;\n}\n`;

/** One small stylesheet that contains only the letters needed to show every font's own name. */
export const fontListUrl = () => {
  const letters = [...new Set(fonts.map((item) => item.family).join(""))].sort().join("");
  return `https://fonts.googleapis.com/css2?${fonts.map((item) => `family=${item.family.replace(/ /g, "+")}`).join("&")}&text=${encodeURIComponent(letters)}&display=swap`;
};

export const themeVars = (design) => ({
  ...Object.fromEntries(colourRoles.map(({ key }) => [`--color-${key}`, design.colours[key]])),
  "--color-on-accent": onAccent(design.colours),
  "--font-display": fontStack(design.display),
  "--font-body": fontStack(design.body),
});

export const themeCss = (design) =>
  `/* Written by the Design Studio. Colours and fonts used across the app live here. */\n${(design.custom || []).filter((item) => item.file).map(fontFace).join("")}@theme static {\n${Object.entries(themeVars(design))
    .map(([name, value]) => `  ${name}: ${value};`)
    .join("\n")}\n}\n`;

/** Reads a theme back, so the studio opens on what the app uses now. Unknown values keep the default. */
export function parseTheme(css, html = "") {
  const value = (name) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim();
  const family = (name, fallback) => value(name)?.match(/^"([^"]+)"/)?.[1] || fallback;
  const colours = coloursOf(palettes[0]);
  for (const { key } of colourRoles) {
    const found = value(`color-${key}`);
    if (/^#[0-9a-f]{6}$/i.test(found || "")) colours[key] = found.toLowerCase();
  }
  const uploaded = [...css.matchAll(/font-family: "([^"]+)";\s*src: url\("\.\/fonts\/([\w.-]+)"\)/g)].map(([, name, file]) => ({ family: name, file }));
  const result = { colours, display: family("font-display", "Bricolage Grotesque"), body: family("font-body", "Inter"), custom: uploaded };
  for (const name of new Set([result.display, result.body])) {
    if (fonts.some((item) => item.family === name) || customFont(result, name)) continue;
    result.custom.push({ family: name, single: !html.includes(`family=${name.replace(/ /g, "+")}:`) });
  }
  return result;
}

export function withFonts(html, design) {
  const link = `<link id="theme-fonts" rel="stylesheet" href="${fontsUrl(design)}" />`;
  return /<link id="theme-fonts"[^>]*>/.test(html) ? html.replace(/<link id="theme-fonts"[^>]*>/, link) : html.replace("</head>", `  ${link}\n  </head>`);
}

export const withTheme = (css) =>
  css.includes("theme.css") ? css : css.replace(/@import "tailwindcss";?/, '@import "tailwindcss";\n@import "./theme.css";');

export const parseEffects = (source) =>
  Object.fromEntries(effects.map(({ key }) => [key, new RegExp(`${key}:\\s*true`).test(source)]));

export const effectsSource = (values) =>
  `// Written by the Design Studio. These apply to the whole site without changing any component.\nexport default {\n${effects
    .map(({ key }) => `  ${key}: ${Boolean(values[key])},`)
    .join("\n")}\n};\n`;

export function surprise() {
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  return { ...any(pairs), colours: coloursOf(any(palettes)) };
}

/* ── The user's own palettes and fonts, kept in this browser for every project ── */

const LIBRARY = "capstone-design-library";

export function loadLibrary() {
  try {
    const { palettes: own = [], fonts: added = [] } = JSON.parse(localStorage.getItem(LIBRARY)) || {};
    return { palettes: own, fonts: added };
  } catch {
    return { palettes: [], fonts: [] };
  }
}

export function saveLibrary(library) {
  try { localStorage.setItem(LIBRARY, JSON.stringify(library)); } catch { /* private window */ }
}
