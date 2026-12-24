/** The mark is a capstone: the last stone, set on top of a finished structure. Same shape as public/favicon.svg. */
export default function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-ink">
      <svg viewBox="4 4 24 22" className="h-6 w-auto" aria-hidden="true" strokeLinejoin="round">
        <path d="M16 5.5 19.9 12.5H12.1Z" className="fill-brand stroke-brand" />
        <path d="M10.4 15.6H21.6L26.8 25H5.2Z" fill="currentColor" stroke="currentColor" />
      </svg>
      Capstone
    </span>
  );
}
