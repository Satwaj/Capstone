import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Shuffle, Upload, X } from "lucide-react";
import * as design from "../lib/design.js";
import { Button, Notice, Spinner, inputClass } from "./ui.jsx";

const THEME = "src/theme.css";
const EFFECTS = "src/effects/settings.js";

function Swatches({ colours, className = "h-8" }) {
  return (
    <span className={`flex overflow-hidden rounded ${className}`} aria-hidden="true">
      {["page", "surface", "line", "muted", "ink", "accent"].map((key) => <span key={key} className="flex-1" style={{ background: colours[key] }} />)}
    </span>
  );
}

function FontSelect({ label, value, own, onChange }) {
  const kinds = [...new Set(design.fonts.map((item) => item.kind))];
  return (
    <label className="text-sm">
      <span className="mb-1 block text-ink-mute">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded-md border border-line-strong bg-base px-2 py-2 text-ink">
        {own.length > 0 && <optgroup label="Yours">{own.map((item) => <option key={item.family}>{item.family}</option>)}</optgroup>}
        {kinds.map((kind) => (
          <optgroup key={kind} label={kind}>
            {design.fonts.filter((item) => item.kind === kind).map((item) => <option key={item.family}>{item.family}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function PaletteButton({ palette, active, onChoose, onDelete }) {
  return (
    <div className="relative">
      <button type="button" aria-pressed={active} onClick={onChoose} className="block w-full rounded-md text-left">
        <Swatches colours={palette} className={`h-10 ring-offset-2 ring-offset-base ${active ? "ring-2 ring-ink" : "ring-1 ring-line-strong"}`} />
        <span className="mt-1.5 block truncate pr-5 text-xs">{palette.name}</span>
      </button>
      {onDelete && <button type="button" aria-label={`Delete palette ${palette.name}`} onClick={onDelete} className="absolute right-0 bottom-0 rounded p-0.5 hover:text-ink"><X className="size-3" /></button>}
    </div>
  );
}

/** Add a font by its Google Fonts name, or from a file. */
function FontImport({ onGoogle, onFile }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const picker = useRef(null);

  const run = async (task) => {
    setBusy(true);
    setError(null);
    try { await task(); setName(""); } catch (failure) { setError(failure.message); }
    setBusy(false);
  };

  return (
    <div className="mt-5 border-t border-line pt-4">
      <h4 className="mb-2 text-ink">Import a font</h4>
      <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); run(async () => onGoogle(await design.findGoogleFont(name))); }}>
        <input aria-label="Google Fonts name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Google Fonts name" className={`${inputClass} min-w-40 flex-1 basis-40`} />
        <Button type="submit" busy={busy} disabled={!name.trim()}>Add font</Button>
        <Button disabled={busy} onClick={() => picker.current.click()}><Upload className="size-4" aria-hidden="true" />Upload file</Button>
        <input ref={picker} type="file" hidden accept=".woff2,.woff,.ttf,.otf" onChange={(event) => {
          const [file] = event.target.files;
          event.target.value = "";
          if (file) run(async () => { const data = await file.arrayBuffer(); await onFile(design.readFontFile(file.name, data), data); });
        }} />
      </form>
      <p className="mt-2 text-xs text-ink-mute">WOFF2, WOFF, TTF or OTF up to 1.5 MB. Only upload fonts you are allowed to use on a website.</p>
      {error && <p role="alert" className="mt-2 text-bad">{error}</p>}
    </div>
  );
}

const toBase64 = (buffer) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(",")[1]);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(new Blob([buffer]));
});

/**
 * Changes how the app looks without using the AI. Choices are sent to the preview straight
 * away, and only written to the project when the user applies them.
 */
export default function DesignPanel({ agent, visible, sendToPreview, onApplied, onAskAi, busy }) {
  const [saved, setSaved] = useState(null); // what is in the project now
  const [draft, setDraft] = useState(null);
  const [mix, setMix] = useState(null); // { first, second, amount }
  const [error, setError] = useState(null);
  const [applying, setApplying] = useState(false);
  const [library, setLibrary] = useState(design.loadLibrary);
  const [paletteName, setPaletteName] = useState("");
  const [seed, setSeed] = useState("#c4321c");
  const [uploads, setUploads] = useState([]); // { family, file, data }, not in the project yet

  useEffect(() => {
    if (!visible) return undefined;
    let cancelled = false;
    const readOr = (path) => agent.read(path).then((file) => file.content, () => "");
    Promise.all([readOr(THEME), readOr(EFFECTS), readOr("index.html")]).then(([theme, effects, html]) => {
      if (cancelled) return;
      const current = { ...design.parseTheme(theme, html), effects: design.parseEffects(effects), hasEffects: Boolean(effects) };
      setSaved(current);
      setDraft((existing) => existing || current);
    });
    return () => { cancelled = true; };
  }, [agent, visible]);

  const changed = useMemo(() => Boolean(draft && saved) && JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  useEffect(() => {
    if (draft && changed) sendToPreview({ vars: design.themeVars(draft), fontsUrl: design.fontsUrl(draft), fontFiles: uploads });
  }, [draft, changed, sendToPreview, uploads]);

  if (!draft) return <div className="p-6"><Spinner /></div>;

  const update = (values) => setDraft((current) => ({ ...current, ...values }));
  const choosePalette = (palette) => { setMix(null); update({ colours: design.coloursOf(palette) }); };
  const changeMix = (values) => {
    const next = { first: draft.colours, second: design.palettes[3], amount: 0.5, ...mix, ...values };
    setMix(next);
    update({ colours: design.mixPalettes(next.first, next.second, next.amount) });
  };
  const updateLibrary = (next) => { setLibrary(next); design.saveLibrary(next); };
  const savePalette = (event) => {
    event.preventDefault();
    const name = paletteName.trim();
    if (!name) return;
    updateLibrary({ ...library, palettes: [...library.palettes.filter((item) => item.name !== name), { name, ...design.coloursOf(draft.colours) }] });
    setPaletteName("");
    setMix(null);
  };
  const generate = (dark) => { setMix(null); update({ colours: design.paletteFrom(seed, dark) }); };

  // Fonts this project already has, then ones added by name in other projects.
  const ownFonts = [...draft.custom, ...library.fonts.filter((item) => !draft.custom.some((own) => own.family === item.family))];
  const addFont = (font, values) => update({ custom: [...draft.custom.filter((item) => item.family !== font.family), font], ...values });
  const chooseFont = (role, family) => {
    const own = ownFonts.find((item) => item.family === family);
    if (own) addFont(own, { [role]: family });
    else update({ [role]: family });
  };
  const importGoogle = (font) => {
    if (design.fonts.some((item) => item.family === font.family)) return update({ display: font.family });
    updateLibrary({ ...library, fonts: [...library.fonts.filter((item) => item.family !== font.family), font] });
    return addFont(font, { display: font.family });
  };
  const importFile = async (font, data) => {
    const face = await new FontFace(JSON.stringify(font.family), data).load().catch(() => { throw new Error("The browser cannot read this font. The file may be damaged."); });
    document.fonts.add(face);
    setUploads((current) => [...current.filter((item) => item.family !== font.family), { ...font, data }]);
    addFont(font, { display: font.family });
  };

  const clearPreview = () => sendToPreview({
    vars: Object.fromEntries(Object.keys(design.themeVars(draft)).map((name) => [name, null])),
    fontsUrl: design.fontsUrl(saved),
  });
  const reset = () => { setMix(null); setUploads([]); setDraft(saved); clearPreview(); };

  const apply = async () => {
    setApplying(true);
    setError(null);
    try {
      const [html, css] = await Promise.all([agent.read("index.html"), agent.read("src/index.css")]);
      // Fonts first, so the stylesheet never points at a file that is not there yet.
      for (const { family, file, data } of uploads) {
        if (draft.custom.some((item) => item.family === family)) await agent.write(`src/fonts/${file}`, await toBase64(data), "base64");
      }
      await agent.write(THEME, design.themeCss(draft));
      const nextHtml = design.withFonts(html.content, draft);
      if (nextHtml !== html.content) await agent.write("index.html", nextHtml);
      const nextCss = design.withTheme(css.content);
      if (nextCss !== css.content) await agent.write("src/index.css", nextCss);
      if (draft.hasEffects) await agent.write(EFFECTS, design.effectsSource(draft.effects));
      clearPreview();
      setSaved(draft);
      setUploads([]);
      setMix(null);
      await onApplied();
    } catch (failure) {
      setError(failure.message);
    }
    setApplying(false);
  };

  const allPalettes = [...library.palettes, ...design.palettes.filter((item) => !library.palettes.some((own) => own.name === item.name))];
  const warnings = design.problems(draft.colours);
  const isPalette = (palette) => !mix && design.colourRoles.every(({ key }) => palette[key] === draft.colours[key]);

  return (
    <section aria-label="Design studio" className="flex h-full flex-col text-sm">
      <link rel="stylesheet" href={design.fontListUrl()} />
      <div className="min-h-0 flex-1 space-y-9 overflow-y-auto p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-medium text-ink">Design</h2>
            <p className="text-ink-mute">Changes show in the preview at once. No AI, no tokens.</p>
          </div>
          <Button onClick={() => { setMix(null); update(design.surprise()); }}><Shuffle className="size-4" aria-hidden="true" />Surprise me</Button>
        </div>

        <div>
          <h3 className="mb-3 text-ink">Colours</h3>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-3">
            {library.palettes.map((palette) => (
              <PaletteButton key={`own-${palette.name}`} palette={palette} active={isPalette(palette)} onChoose={() => choosePalette(palette)}
                onDelete={() => updateLibrary({ ...library, palettes: library.palettes.filter((item) => item !== palette) })} />
            ))}
            {design.palettes.map((palette) => <PaletteButton key={palette.name} palette={palette} active={isPalette(palette)} onChoose={() => choosePalette(palette)} />)}
          </div>

          <div className="mt-6 border-t border-line pt-4">
            <h4 className="mb-3 text-ink">Make your own</h4>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2">
                <span>From one colour</span>
                <input type="color" value={seed} onChange={(event) => setSeed(event.target.value)} className="h-9 w-12 cursor-pointer rounded border border-line-strong bg-transparent p-0.5" />
              </label>
              <Button onClick={() => generate(false)}>Light</Button>
              <Button onClick={() => generate(true)}>Dark</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-ink">Mix with</span>
              <select aria-label="Palette to mix in" value={mix ? mix.second.name : ""} onChange={(event) => changeMix({ second: allPalettes.find((item) => item.name === event.target.value) })} className="rounded-md border border-line-strong bg-base px-2 py-1.5 text-ink">
                <option value="" disabled>Choose a palette</option>
                {allPalettes.map((item) => <option key={item.name}>{item.name}</option>)}
              </select>
              {mix && <input type="range" min="0" max="100" value={Math.round(mix.amount * 100)} aria-label="Amount of the second palette" onChange={(event) => changeMix({ amount: Number(event.target.value) / 100 })} className="min-w-40 flex-1 accent-white" />}
            </div>
            <div className="mt-4 flex flex-wrap gap-4">
              {design.colourRoles.map(({ key, label }) => (
                <label key={key} className="flex cursor-pointer flex-col items-center gap-1 text-xs">
                  <input type="color" value={draft.colours[key]} onChange={(event) => { setMix(null); update({ colours: { ...draft.colours, [key]: event.target.value } }); }} className="h-9 w-12 cursor-pointer rounded border border-line-strong bg-transparent p-0.5" />
                  {label}
                </label>
              ))}
            </div>
            {warnings.length > 0 && (
              <p className="mt-4 flex flex-wrap items-center gap-3 text-warn">
                {warnings.join(". ")}.
                <Button onClick={() => { setMix(null); update({ colours: design.repair(draft.colours) }); }}>Make text readable</Button>
              </p>
            )}
            <form onSubmit={savePalette} className="mt-4 flex gap-2">
              <input aria-label="Palette name" maxLength={30} value={paletteName} onChange={(event) => setPaletteName(event.target.value)} placeholder="Name this palette" className={`${inputClass} max-w-56`} />
              <Button type="submit" disabled={!paletteName.trim()}>Save palette</Button>
            </form>
            <p className="mt-2 text-xs text-ink-mute">Saved palettes stay in this browser and work in all your projects.</p>
          </div>
        </div>

        <div>
          <h3 className="mb-3 text-ink">Fonts</h3>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-x-4">
            {design.pairs.map((pair) => {
              const active = draft.display === pair.display && draft.body === pair.body;
              return (
                <button key={pair.display} type="button" aria-pressed={active} onClick={() => update(pair)} className={`flex items-center justify-between gap-2 border-b border-line py-2.5 text-left ${active ? "text-ink" : "hover:text-ink"}`}>
                  <span className="min-w-0">
                    <span className="block truncate text-lg leading-tight" style={{ fontFamily: design.fontStack(pair.display) }}>{pair.display}</span>
                    <span className="block truncate text-xs text-ink-mute" style={{ fontFamily: design.fontStack(pair.body) }}>{pair.body}</span>
                  </span>
                  {active && <Check className="size-4 shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FontSelect label="Headings" value={draft.display} own={ownFonts} onChange={(family) => chooseFont("display", family)} />
            <FontSelect label="Text" value={draft.body} own={ownFonts} onChange={(family) => chooseFont("body", family)} />
          </div>
          <FontImport onGoogle={importGoogle} onFile={importFile} />
        </div>

        <div>
          <h3 className="mb-1 text-ink">Motion</h3>
          <p className="mb-3 text-ink-mute">Applied to the whole site. Visitors who prefer less motion do not see it.</p>
          {draft.hasEffects ? design.effects.map(({ key, label, hint }) => (
            <label key={key} className="flex cursor-pointer items-start gap-3 border-b border-line py-2.5">
              <input type="checkbox" checked={draft.effects[key]} onChange={(event) => update({ effects: { ...draft.effects, [key]: event.target.checked } })} className="mt-1 accent-white" />
              <span><span className="block text-ink">{label}</span><span className="text-ink-mute">{hint}</span></span>
            </label>
          )) : <p>This project has no src/effects folder, so site-wide motion is not available.</p>}

          <h4 className="mt-6 mb-1 text-ink">Add to a part of the page</h4>
          <p className="mb-2 text-ink-mute">These use one short AI request each.</p>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-x-4">
            {design.effectIdeas.map((idea) => (
              <li key={idea.name}>
                <button type="button" disabled={busy || changed} onClick={() => onAskAi(idea.prompt)} className="w-full border-b border-line py-2.5 text-left hover:text-ink disabled:opacity-50">
                  <span className="block text-ink">{idea.name}</span><span className="text-xs text-ink-mute">{idea.hint}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {error && <div className="px-5 pb-3"><Notice onClose={() => setError(null)}>{error}</Notice></div>}
      <div className="flex items-center gap-2 border-t border-line p-3">
        <p className="flex-1 text-ink-mute">{changed ? "Trying it out. Not saved yet." : "This is what your app uses."}</p>
        <Button variant="quiet" disabled={!changed || applying} onClick={reset}>Undo</Button>
        <Button variant="primary" disabled={!changed} busy={applying} onClick={apply}>Apply to app</Button>
      </div>
    </section>
  );
}
