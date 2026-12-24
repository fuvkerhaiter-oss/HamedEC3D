"use client";

/** Drag, wheel, pinch and "fly to" for the map: moves a <g> inside an SVG without re-rendering React. */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { SITE, SITE_H, SITE_W } from "@/features/mall-plan/plan-data";

export interface View {
  /** Pixels per metre. */
  k: number;
  /** Screen position of the world origin. */
  x: number;
  y: number;
}

const MAX_K = 26;
const EASE = (t: number) => 1 - (1 - t) ** 3;

export function usePanZoom(svg: RefObject<SVGSVGElement | null>, layer: RefObject<SVGGElement | null>, onTap: (x: number, z: number, target: Element | null) => void) {
  const view = useRef<View>({ k: 1, x: 0, y: 0 });
  const size = useRef({ w: 1, h: 1 });
  const fly = useRef(0);
  const tap = useRef(onTap);
  /** Zoomed in enough to read small print (aisle names…). */
  const [near, setNear] = useState(false);
  useEffect(() => {
    tap.current = onTap;
  }, [onTap]);

  const fitK = () => Math.min(size.current.w / SITE_W, size.current.h / SITE_H) * 0.985;
  const apply = useCallback((v: View) => {
    const { w, h } = size.current;
    const k = Math.min(MAX_K, Math.max(fitK(), v.k));
    // The building never leaves the frame; centred when it is smaller than the frame.
    const clamp = (pos: number, min: number, len: number, frame: number) => {
      const at = pos + min * k;
      const span = len * k;
      if (span <= frame) return (frame - span) / 2 - min * k;
      return Math.min(0, Math.max(frame - span, at)) - min * k;
    };
    const next = { k, x: clamp(v.x, SITE.minX, SITE_W, w), y: clamp(v.y, SITE.minZ, SITE_H, h) };
    view.current = next;
    layer.current?.setAttribute("transform", `translate(${next.x.toFixed(2)} ${next.y.toFixed(2)}) scale(${next.k.toFixed(4)})`);
    setNear(k > 11);
  }, [layer]);

  const flyTo = useCallback((x: number, z: number, k: number, ms = 450) => {
    cancelAnimationFrame(fly.current);
    const from = view.current;
    const { w, h } = size.current;
    // Interpolate the world point in the middle of the frame, so the trip looks straight.
    const cx = (w / 2 - from.x) / from.k;
    const cz = (h / 2 - from.y) / from.k;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = ms ? Math.min(1, (now - t0) / ms) : 1;
      const e = EASE(Math.max(0, t));
      const kk = from.k * (k / from.k) ** e;
      apply({ k: kk, x: w / 2 - (cx + (x - cx) * e) * kk, y: h / 2 - (cz + (z - cz) * e) * kk });
      if (t < 1) fly.current = requestAnimationFrame(step);
    };
    if (ms) fly.current = requestAnimationFrame(step);
    else step(t0);
  }, [apply]);

  /** Shows a rectangle of the world with some air around it. */
  const fitBox = useCallback((x0: number, z0: number, x1: number, z1: number) => {
    const { w, h } = size.current;
    const k = Math.min(w / (x1 - x0 + 24), h / (z1 - z0 + 30), 12);
    flyTo((x0 + x1) / 2, (z0 + z1) / 2, Math.max(fitK(), k));
  }, [flyTo]);
  const fitAll = useCallback((ms = 450) => flyTo(SITE.minX + SITE_W / 2, SITE.minZ + SITE_H / 2, fitK(), ms), [flyTo]);
  const zoomBy = useCallback((f: number) => {
    const { w, h } = size.current;
    const v = view.current;
    flyTo((w / 2 - v.x) / v.k, (h / 2 - v.y) / v.k, Math.min(MAX_K, Math.max(fitK(), v.k * f)), 220);
  }, [flyTo]);

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    let first = true;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const whole = first || view.current.k <= fitK() * 1.02;
      size.current = { w: r.width, h: r.height };
      if (whole) fitAll(0);
      else apply(view.current);
      first = false;
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();

    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let downTarget: Element | null = null;
    const at = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const zoomAt = (px: number, py: number, f: number) => {
      const v = view.current;
      const k = Math.min(MAX_K, Math.max(fitK(), v.k * f));
      const r = k / v.k;
      apply({ k, x: px - (px - v.x) * r, y: py - (py - v.y) * r });
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      cancelAnimationFrame(fly.current);
      if (!pts.size) {
        moved = 0;
        downTarget = e.target instanceof Element ? e.target : null;
      }
      pts.set(e.pointerId, at(e));
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
    };
    const onMove = (e: PointerEvent) => {
      const was = pts.get(e.pointerId);
      if (!was) return;
      const now = at(e);
      const others = [...pts.entries()].filter(([id]) => id !== e.pointerId);
      moved += Math.hypot(now.x - was.x, now.y - was.y);
      if (others.length) {
        const o = others[0]![1];
        const before = Math.hypot(was.x - o.x, was.y - o.y);
        const after = Math.hypot(now.x - o.x, now.y - o.y);
        moved += 20; // two fingers are never a tap
        if (before > 0) zoomAt((now.x + o.x) / 2, (now.y + o.y) / 2, after / before);
        const v = view.current;
        apply({ k: v.k, x: v.x + (now.x - was.x) / 2, y: v.y + (now.y - was.y) / 2 });
      } else if (moved > 6) {
        const v = view.current;
        apply({ k: v.k, x: v.x + now.x - was.x, y: v.y + now.y - was.y });
      }
      pts.set(e.pointerId, now);
    };
    const onUp = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (e.type === "pointerup" && !pts.size && moved <= 8) {
        const p = at(e);
        const v = view.current;
        tap.current((p.x - v.x) / v.k, (p.y - v.y) / v.k, downTarget);
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(fly.current);
      const p = at(e);
      zoomAt(p.x, p.y, Math.exp(-Math.max(-120, Math.min(120, e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY)) * 0.0022));
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      cancelAnimationFrame(fly.current);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
    };
  }, [svg, apply, fitAll]);

  return { near, flyTo, fitBox, fitAll, zoomBy };
}
