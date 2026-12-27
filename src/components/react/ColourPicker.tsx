import { useEffect, useId, useMemo, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { ArrowRightIcon, CheckIcon } from '@phosphor-icons/react';
import { COLOURS, FAMILIES, SAMPLE_POT_PRICE_CENTS, readableOn, type ColourFamily } from '../../data/colours';
import { addItem, hydrateCart, openDrawer } from '../../lib/cart';
import { formatPrice } from '../../lib/format';

function Room({ hex, name }: { hex: string; name: string }) {
  const ink = readableOn(hex);
  return (
    <svg
      viewBox="0 0 800 520"
      role="img"
      aria-label={`Preview of a room elevation with the wall painted ${name}`}
      className="block h-auto w-full"
    >
      {/* Wall */}
      <motion.rect x="0" y="0" width="800" height="420" initial={false} animate={{ fill: hex }} transition={{ duration: 0.5, ease: [0.25, 1, 0.5, 1] }} />
      <rect x="0" y="0" width="800" height="16" fill="#000" opacity="0.07" />
      <rect x="0" y="0" width="44" height="420" fill="#000" opacity="0.05" />
      <rect x="756" y="0" width="44" height="420" fill="#000" opacity="0.03" />

      {/* Pendant lamp */}
      <g color={ink} stroke="currentColor" fill="currentColor">
        <line x1="300" y1="16" x2="300" y2="104" strokeWidth="2" />
        <path d="M262 150a38 38 0 0 1 76 0z" transform="translate(0 -4)" stroke="none" opacity="0.92" />
        <rect x="296" y="98" width="8" height="10" stroke="none" />
      </g>

      {/* Framed drawing */}
      <rect x="92" y="120" width="150" height="190" fill="#F7F4EF" />
      <rect x="92" y="120" width="150" height="190" fill="none" stroke="#1C1B19" strokeWidth="5" />
      <g stroke="#1C1B19" strokeWidth="1.5" fill="none" opacity="0.8">
        <rect x="116" y="146" width="102" height="64" />
        <line x1="116" y1="178" x2="218" y2="178" />
        <line x1="160" y1="146" x2="160" y2="210" />
        <line x1="116" y1="236" x2="196" y2="236" />
        <line x1="116" y1="254" x2="176" y2="254" />
      </g>
      <rect x="116" y="146" width="44" height="32" fill="#D35F2D" />

      {/* Window */}
      <g>
        <rect x="440" y="72" width="270" height="270" fill="#D8D2C7" />
        <rect x="440" y="72" width="270" height="270" fill="none" stroke={ink} strokeWidth="8" />
        <line x1="575" y1="72" x2="575" y2="342" stroke={ink} strokeWidth="6" />
        <line x1="440" y1="207" x2="710" y2="207" stroke={ink} strokeWidth="6" />
        <rect x="428" y="342" width="294" height="12" fill={ink} opacity="0.9" />
      </g>

      {/* Skirting and floor */}
      <rect x="0" y="392" width="800" height="28" fill="#F7F4EF" />
      <rect x="0" y="392" width="800" height="28" fill="none" stroke="#1C1B19" strokeOpacity="0.25" />
      <rect x="0" y="420" width="800" height="100" fill="#3A3835" />
      <g stroke="#F7F4EF" strokeOpacity="0.14" strokeWidth="2">
        <line x1="0" y1="458" x2="800" y2="458" />
        <line x1="0" y1="494" x2="800" y2="494" />
      </g>

      {/* Colour label */}
      <text x="44" y="372" fill={ink} fontFamily="'Bricolage Grotesque Variable', sans-serif" fontSize="22" fontWeight="600">
        {name}
      </text>
    </svg>
  );
}

export default function ColourPicker() {
  const groupName = useId();
  const [family, setFamily] = useState<'All' | ColourFamily>('All');
  const [selectedId, setSelectedId] = useState(COLOURS[8]!.id);
  const [added, setAdded] = useState(false);

  const selected = COLOURS.find((c) => c.id === selectedId) ?? COLOURS[0]!;
  const visible = useMemo(() => (family === 'All' ? COLOURS : COLOURS.filter((c) => c.family === family)), [family]);

  useEffect(() => {
    hydrateCart();
    const fromUrl = new URLSearchParams(window.location.search).get('colour');
    const match = COLOURS.find((c) => c.id === fromUrl);
    if (match) setSelectedId(match.id);
  }, []);

  function choose(id: string) {
    setSelectedId(id);
    const url = new URL(window.location.href);
    url.searchParams.set('colour', id);
    window.history.replaceState(window.history.state, '', url);
  }

  function addSample() {
    addItem({
      id: `sample:${selected.id}`,
      kind: 'sample',
      name: `${selected.name} sample pot`,
      unit: 'per 2 fl oz pot',
      priceCents: SAMPLE_POT_PRICE_CENTS,
      imageKey: 'paint-orange',
      href: `/colours?colour=${selected.id}`,
      hex: selected.hex,
    });
    setAdded(true);
    openDrawer();
    window.setTimeout(() => setAdded(false), 2200);
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-7">
          <div className="lg:sticky lg:top-8">
            <Room hex={selected.hex} name={selected.name} />
            <p className="mt-4 text-sm text-muted">
              Screens vary, so a sample pot is the only reliable way to judge a colour. This preview is an illustration.
            </p>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div aria-live="polite">
            <p className="label text-muted">{selected.family}</p>
            <h2 className="mt-2 font-heading text-h1">{selected.name}</h2>
            <p className="mt-2 font-mono text-sm tracking-wide text-muted">{selected.hex.toUpperCase()}</p>
          </div>

          <div className="mt-8 border-t border-charcoal pt-6">
            <p className="flex items-baseline justify-between gap-4">
              <span>Sample pot, 2 fl oz</span>
              <span className="font-semibold tabular-nums">{formatPrice(SAMPLE_POT_PRICE_CENTS)}</span>
            </p>
            <button type="button" onClick={addSample} className="btn btn-primary mt-5 w-full sm:w-auto">
              Add sample to cart
            </button>
            <p className="mt-3 h-6 text-sm" role="status">
              {added && (
                <span className="inline-flex items-center gap-2">
                  <CheckIcon size={18} aria-hidden="true" />
                  Sample added.
                </span>
              )}
            </p>
            <a href="/products/interior-matt-emulsion-1gal" className="link inline-flex items-center gap-2 font-semibold">
              Interior matt emulsion, 1 gal
              <ArrowRightIcon size={18} aria-hidden="true" />
            </a>
          </div>

          <fieldset className="mt-12">
            <legend className="label mb-3">Filter by family</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              {(['All', ...FAMILIES] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFamily(f)}
                  aria-pressed={family === f}
                  className="min-h-11 text-sm underline-offset-[0.4em] decoration-2 decoration-ember aria-pressed:font-semibold aria-pressed:underline hover:underline"
                >
                  {f}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-6">
            <legend className="sr-only">Choose a wall colour</legend>
            <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-4 xl:grid-cols-6">
              {visible.map((c) => (
                <label key={c.id} className="swatch relative block cursor-pointer">
                  <input
                    type="radio"
                    name={groupName}
                    value={c.id}
                    checked={c.id === selected.id}
                    onChange={() => choose(c.id)}
                    className="peer sr-only"
                  />
                  <span
                    className="block aspect-square w-full border border-charcoal/25 transition-transform duration-200 peer-checked:outline peer-checked:outline-[3px] peer-checked:outline-offset-[3px] peer-checked:outline-ember peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-[3px] peer-focus-visible:outline-ember motion-safe:hover:-translate-y-0.5"
                    style={{ backgroundColor: c.hex }}
                  />
                  <span className="sr-only">
                    {c.name}, {c.family}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </div>
    </MotionConfig>
  );
}
