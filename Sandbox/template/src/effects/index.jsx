/**
 * Ready-made motion, built on GSAP. Every effect does nothing when the visitor
 * has asked their device for reduced motion.
 *
 * <Reveal>, <Stagger>, <TextReveal>, <Marquee>, <CountUp>, <Parallax>, <Tilt>, <Magnetic>
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import settings from "./settings.js";

gsap.registerPlugin(ScrollTrigger, SplitText);

/** Runs a GSAP animation on an element and undoes it completely on unmount. */
function useMotion(animate) {
  const ref = useRef(null);
  useEffect(() => {
    const media = gsap.matchMedia(ref.current);
    media.add("(prefers-reduced-motion: no-preference)", () => animate(ref.current));
    return () => media.revert();
    // Effects read their options once, when they mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

const onEnter = (trigger) => ({ trigger, start: "top 85%", once: true });

/** Fades and slides its content in when scrolled into view. */
export function Reveal({ as: Tag = "div", y = 32, delay = 0, ...props }) {
  const ref = useMotion((el) => { gsap.from(el, { y, autoAlpha: 0, duration: 0.8, delay, ease: "power3.out", scrollTrigger: onEnter(el) }); });
  return <Tag ref={ref} {...props} />;
}

/** Like Reveal, but its direct children arrive one after another. For lists and grids. */
export function Stagger({ as: Tag = "div", y = 24, each = 0.09, ...props }) {
  const ref = useMotion((el) => { gsap.from(el.children, { y, autoAlpha: 0, duration: 0.7, stagger: each, ease: "power3.out", scrollTrigger: onEnter(el) }); });
  return <Tag ref={ref} {...props} />;
}

const splitIn = (el, delay = 0) => {
  SplitText.create(el, {
    type: "lines,words",
    mask: "lines",
    autoSplit: true,
    onSplit: (split) => gsap.from(split.words, { yPercent: 110, duration: 0.8, delay, stagger: 0.035, ease: "power4.out", scrollTrigger: onEnter(el) }),
  });
};

/** A heading whose words rise into place. Children must be plain text. */
export function TextReveal({ as: Tag = "h2", delay = 0, ...props }) {
  const ref = useMotion((el) => splitIn(el, delay));
  return <Tag ref={ref} {...props} />;
}

/** Endless horizontal strip. `speed` is pixels per second. Pauses on hover. */
export function Marquee({ children, speed = 60, reverse = false, className = "" }) {
  const ref = useMotion((el) => {
    const track = el.firstElementChild;
    const width = track.scrollWidth / 2;
    const tween = gsap.fromTo(track, { x: reverse ? -width : 0 }, { x: reverse ? 0 : -width, duration: width / speed, ease: "none", repeat: -1 });
    const pause = () => tween.pause();
    const play = () => tween.play();
    el.addEventListener("pointerenter", pause);
    el.addEventListener("pointerleave", play);
    return () => { el.removeEventListener("pointerenter", pause); el.removeEventListener("pointerleave", play); };
  });
  return (
    <div ref={ref} className={`w-full min-w-0 overflow-hidden [contain:inline-size] ${className}`}>
      <div className="flex w-max">
        <div className="flex shrink-0 items-center">{children}</div>
        <div className="flex shrink-0 items-center" aria-hidden="true">{children}</div>
      </div>
    </div>
  );
}

/** Counts up to a number once it is visible. */
export function CountUp({ to, decimals = 0, prefix = "", suffix = "", ...props }) {
  const format = (value) => prefix + value.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
  const ref = useMotion((el) => {
    const state = { value: 0 };
    gsap.to(state, { value: to, duration: 1.6, ease: "power2.out", scrollTrigger: onEnter(el), onUpdate: () => { el.textContent = format(state.value); } });
  });
  return <span ref={ref} {...props}>{format(to)}</span>;
}

/** Drifts slower or faster than the page. `amount` is the distance in percent. */
export function Parallax({ amount = 15, ...props }) {
  const ref = useMotion((el) => { gsap.fromTo(el, { yPercent: -amount }, { yPercent: amount, ease: "none", scrollTrigger: { trigger: el, scrub: true } }); });
  return <div ref={ref} {...props} />;
}

/** Leans towards the pointer in 3D. */
export function Tilt({ max = 8, ...props }) {
  const ref = useMotion((el) => {
    gsap.set(el, { transformPerspective: 800 });
    const rotateX = gsap.quickTo(el, "rotationX", { duration: 0.4 });
    const rotateY = gsap.quickTo(el, "rotationY", { duration: 0.4 });
    const move = (event) => {
      const box = el.getBoundingClientRect();
      rotateY(((event.clientX - box.left) / box.width - 0.5) * 2 * max);
      rotateX(-((event.clientY - box.top) / box.height - 0.5) * 2 * max);
    };
    const leave = () => { rotateX(0); rotateY(0); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  });
  return <div ref={ref} {...props} />;
}

/** Pulls its content slightly towards the pointer. For one important button. */
export function Magnetic({ strength = 0.3, className = "inline-block", ...props }) {
  const ref = useMotion((el) => {
    const x = gsap.quickTo(el, "x", { duration: 0.4, ease: "power3" });
    const y = gsap.quickTo(el, "y", { duration: 0.4, ease: "power3" });
    const move = (event) => {
      const box = el.getBoundingClientRect();
      x((event.clientX - box.left - box.width / 2) * strength);
      y((event.clientY - box.top - box.height / 2) * strength);
    };
    const leave = () => { x(0); y(0); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  });
  return <div ref={ref} className={className} {...props} />;
}

/** Site-wide effects switched on in settings.js. Rendered once, in main.jsx. */
export function SiteEffects() {
  const bar = useRef(null);

  useEffect(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      let lenis;
      const tick = (time) => lenis.raf(time * 1000);
      if (settings.smoothScroll) {
        lenis = new Lenis({ anchors: true });
        lenis.on("scroll", ScrollTrigger.update);
        gsap.ticker.add(tick);
        gsap.ticker.lagSmoothing(0);
      }
      if (settings.revealSections) {
        // The first section is already on screen, so animating it would only delay the page.
        gsap.utils.toArray("section").slice(1).forEach((el) => {
          gsap.from(el, { y: 40, autoAlpha: 0, duration: 0.9, ease: "power3.out", scrollTrigger: onEnter(el) });
        });
      }
      if (settings.animateHeadings) gsap.utils.toArray("h1, h2").forEach((el) => splitIn(el));
      if (settings.progressBar) {
        gsap.fromTo(bar.current, { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: 0.3 } });
      }
      return () => {
        if (lenis) { gsap.ticker.remove(tick); lenis.destroy(); }
      };
    });
    return () => media.revert();
  }, []);

  if (!settings.progressBar) return null;
  return <div ref={bar} aria-hidden="true" className="fixed inset-x-0 top-0 z-50 h-1 origin-left scale-x-0 bg-accent" />;
}
