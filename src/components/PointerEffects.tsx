"use client";

import { useEffect, useRef } from "react";

import styles from "./PointerEffects.module.css";

const MAGNET_X = 0.16;
const MAGNET_Y = 0.24;
const MAGNET_MAX_X = 6;
const MAGNET_MAX_Y = 4;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Pointer layer for the public pages: a two-part cursor, a soft backlight that
 * trails it, and magnetic affordances for primary actions. The elements ship
 * hidden and only wake up on fine pointers with motion allowed, so touch and
 * reduced-motion visitors keep the native cursor and a still page.
 */
export default function PointerEffects({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const dot = dotRef.current;
    const ring = ringRef.current;
    const glow = glowRef.current;
    if (!dot || !ring || !glow) return;

    const root = document.documentElement;

    let pointerX = window.innerWidth / 2;
    let pointerY = window.innerHeight / 2;
    let ringX = pointerX;
    let ringY = pointerY;
    let glowX = pointerX;
    let glowY = pointerY;
    let visible = false;
    let frame = 0;

    const draw = () => {
      frame = 0;
      ringX += (pointerX - ringX) * 0.24;
      ringY += (pointerY - ringY) * 0.24;
      glowX += (pointerX - glowX) * 0.075;
      glowY += (pointerY - glowY) * 0.075;

      ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0)`;
      glow.style.transform = `translate3d(${glowX}px, ${glowY}px, 0)`;

      if (
        Math.abs(pointerX - ringX) > 0.1 ||
        Math.abs(pointerY - ringY) > 0.1 ||
        Math.abs(pointerX - glowX) > 0.1 ||
        Math.abs(pointerY - glowY) > 0.1
      ) {
        frame = window.requestAnimationFrame(draw);
      }
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(draw);
    };

    const show = () => {
      if (visible) return;
      visible = true;
      root.classList.add("vidwan-cursor");
      dot.dataset.visible = "true";
      ring.dataset.visible = "true";
      glow.dataset.visible = "true";
    };

    const hide = () => {
      visible = false;
      dot.dataset.visible = "false";
      ring.dataset.visible = "false";
      glow.dataset.visible = "false";
    };

    const onPointerMove = (event: PointerEvent) => {
      pointerX = event.clientX;
      pointerY = event.clientY;

      if (!visible) {
        ringX = pointerX;
        ringY = pointerY;
        glowX = pointerX;
        glowY = pointerY;
        show();
      }

      dot.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0)`;
      schedule();
    };

    const onPointerOver = (event: PointerEvent) => {
      const target = event.target as Element | null;
      const dragTarget = target?.closest('[data-cursor="drag"]');
      const interactive = target?.closest("a, button, summary, [data-cursor]");
      ring.dataset.active = interactive ? "true" : "false";
      ring.dataset.label = dragTarget ? "drag" : "";

      // Text fields keep the native I-beam to themselves.
      const field = target?.closest("input, textarea, select");
      const dotsVisible = field ? "false" : visible ? "true" : "false";
      dot.dataset.visible = dotsVisible;
      ring.dataset.visible = dotsVisible;
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      ring.dataset.label = target?.closest('[data-cursor="drag"]') ? "drag" : "";
      ring.dataset.pressed = "true";
    };

    const onPointerUp = () => {
      ring.dataset.pressed = "false";
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerover", onPointerOver, { passive: true });
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);

    const magnets = Array.from(document.querySelectorAll<HTMLElement>("[data-magnetic]"));
    const magnetCleanups = magnets.map((element) => {
      const move = (event: PointerEvent) => {
        const bounds = element.getBoundingClientRect();
        const x = (event.clientX - (bounds.left + bounds.width / 2)) * MAGNET_X;
        const y = (event.clientY - (bounds.top + bounds.height / 2)) * MAGNET_Y;

        element.style.setProperty("--magnet-x", `${clamp(x, -MAGNET_MAX_X, MAGNET_MAX_X)}px`);
        element.style.setProperty("--magnet-y", `${clamp(y, -MAGNET_MAX_Y, MAGNET_MAX_Y)}px`);
      };

      const reset = () => {
        element.style.setProperty("--magnet-x", "0px");
        element.style.setProperty("--magnet-y", "0px");
      };

      element.addEventListener("pointermove", move);
      element.addEventListener("pointerleave", reset);

      return () => {
        element.removeEventListener("pointermove", move);
        element.removeEventListener("pointerleave", reset);
        reset();
      };
    });

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointerleave", hide);
      window.removeEventListener("blur", hide);
      magnetCleanups.forEach((cleanup) => cleanup());
      if (frame) window.cancelAnimationFrame(frame);
      root.classList.remove("vidwan-cursor");
    };
  }, []);

  return (
    <>
      <div
        ref={glowRef}
        className={styles.backlight}
        data-visible="false"
        data-tone={tone}
        aria-hidden="true"
      />
      <div
        ref={ringRef}
        className={styles.ring}
        data-visible="false"
        data-active="false"
        data-pressed="false"
        data-label=""
        data-tone={tone}
        aria-hidden="true"
      />
      <div ref={dotRef} className={styles.dot} data-visible="false" data-tone={tone} aria-hidden="true" />
    </>
  );
}
