import { useEffect, useRef } from "react";
import { Loader2, X } from "lucide-react";

const styles = {
  primary: "bg-ink text-base hover:bg-white",
  secondary: "border border-line-strong text-ink hover:bg-hover",
  quiet: "text-ink-soft hover:bg-hover hover:text-ink",
  danger: "bg-bad text-base hover:bg-red-300",
};

export function Button({ variant = "secondary", busy = false, className = "", children, ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`}
      {...props}
      disabled={busy || props.disabled}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function IconButton({ label, className = "", children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid size-8 shrink-0 place-items-center rounded-md text-ink-mute transition-colors hover:bg-hover hover:text-ink disabled:opacity-40 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export const Spinner = () => <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />;

export function FullPageMessage({ children }) {
  return <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center text-sm" role="status">{children}</div>;
}

export function Notice({ children, onClose }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md border border-bad/50 bg-bad/10 px-3 py-2 text-sm text-ink">
      <span className="min-w-0 flex-1 break-words whitespace-pre-wrap">{children}</span>
      {onClose && <button type="button" aria-label="Dismiss" onClick={onClose} className="p-0.5"><X className="size-4" /></button>}
    </div>
  );
}

/** Uses the browser's own <dialog>, which handles focus and the Escape key. */
export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
    // showModal() focuses the first button it finds, so move on to the field that matters.
    ref.current.querySelector("[data-focus]")?.focus();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === ref.current) onClose(); }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-line-strong bg-panel p-0 text-ink-soft"
    >
      <div className="p-5">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X className="size-4" /></IconButton>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export const inputClass = "w-full rounded-md border border-line-strong bg-base px-3 py-2 text-sm text-ink placeholder:text-ink-mute";

/** A divider that can be dragged, or moved with the arrow keys. */
export function Resizer({ label, axis, onMove }) {
  const vertical = axis === "x";
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      className={`shrink-0 touch-none bg-line transition-colors hover:bg-line-strong ${vertical ? "w-1 cursor-col-resize" : "h-1 cursor-row-resize"}`}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) onMove(vertical ? event.movementX : event.movementY);
      }}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -20, ArrowUp: -20, ArrowRight: 20, ArrowDown: 20 }[event.key];
        if (step) { event.preventDefault(); onMove(step); }
      }}
    />
  );
}
