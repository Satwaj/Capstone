import assert from "node:assert/strict";
import { test } from "node:test";
import * as design from "../src/lib/design.js";

const current = { colours: design.coloursOf(design.palettes[2]), display: "Fraunces", body: "Inter", custom: [] };

test("every palette is readable", () => {
  for (const palette of design.palettes) {
    assert.deepEqual(design.problems(palette), [], palette.name);
    assert.ok(design.contrast(design.onAccent(palette), palette.accent) >= 4.5, `${palette.name} button text`);
  }
});

test("every mix of two palettes stays readable, even light with dark", () => {
  for (const a of design.palettes) for (const b of design.palettes) for (const amount of [0.25, 0.5, 0.75]) {
    const mixed = design.mixPalettes(a, b, amount);
    assert.deepEqual(design.problems(mixed), [], `${a.name} + ${b.name} at ${amount}`);
  }
});

test("colour maths matches known values", () => {
  assert.equal(design.contrast("#000000", "#ffffff"), 21);
  assert.equal(design.mixColours("#123456", "#abcdef", 0), "#123456");
  assert.equal(design.mixColours("#123456", "#abcdef", 1), "#abcdef");
});

test("a theme survives being written and read back", () => {
  assert.deepEqual(design.parseTheme(design.themeCss(current)), current);
  assert.deepEqual(design.parseEffects(design.effectsSource({ progressBar: true })), {
    smoothScroll: false, revealSections: false, animateHeadings: false, progressBar: true,
  });
});

test("files are patched once and keep the rest", () => {
  const html = "<head><title>x</title></head>";
  const once = design.withFonts(html, current);
  assert.equal(design.withFonts(once, current), once);
  assert.match(once, /<title>x<\/title>/);
  assert.match(design.withTheme('@import "tailwindcss";\n.a{}'), /theme\.css";\n\.a\{\}/);
});

test("a palette made from any single colour is readable", () => {
  for (const colour of ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#808080", "#000000", "#ffffff", "#c4321c"]) {
    for (const dark of [false, true]) assert.deepEqual(design.problems(design.paletteFrom(colour, dark)), [], `${colour} ${dark}`);
  }
});

test("imported fonts survive being written and read back", () => {
  const custom = [{ family: "My Brand", file: "my-brand.woff2" }, { family: "Rubik Mono One", single: true }];
  const mine = { ...current, display: "My Brand", body: "Rubik Mono One", custom };
  const html = design.withFonts("<head></head>", mine);
  assert.doesNotMatch(html, /My\+Brand/, "an uploaded font must not be requested from Google");
  assert.match(html, /family=Rubik\+Mono\+One&/);
  assert.deepEqual(design.parseTheme(design.themeCss(mine), html), mine);
  assert.equal(design.fontsUrl({ ...mine, body: "My Brand" }), "data:text/css,");
});

test("font files are recognised by content, not by name", () => {
  const bytes = (text) => new TextEncoder().encode(text).buffer;
  assert.deepEqual(design.readFontFile("Brand_Sans-Bold.ttf", bytes("wOF2....")), { family: "Brand Sans Bold", file: "brand-sans-bold.woff2" });
  assert.throws(() => design.readFontFile("evil.woff2", bytes("<script>")), /not a font/);
});

test("Google font lookup falls back to a single weight and rejects unknown names", async () => {
  const only = (match) => async (url) => ({ ok: match(url) });
  assert.deepEqual(await design.findGoogleFont("lobster", only((url) => url.endsWith("family=Lobster"))), { family: "Lobster", single: true });
  assert.deepEqual(await design.findGoogleFont("IBM Plex Sans", only(() => true)), { family: "IBM Plex Sans", single: false });
  await assert.rejects(design.findGoogleFont("Nope", only(() => false)), /no font called/);
  await assert.rejects(design.findGoogleFont("a&b=c", only(() => true)), /as it appears/);
});
