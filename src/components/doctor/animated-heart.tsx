"use client";

import Image from "next/image";
import { useEffect, useRef, type PointerEvent } from "react";
import "./doctor-motion.css";

export function AnimatedHeart({ compact = false }: { compact?: boolean }) {
  const scene = useRef<HTMLDivElement>(null);
  const frame = useRef(0);

  useEffect(() => {
    const element = scene.current;
    if (!element) return;
    let visible = true;
    const update = () => {
      element.dataset.motionActive = String(
        visible && document.visibilityState === "visible",
      );
    };
    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? false;
        update();
      },
      { threshold: 0.05 },
    );
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      cancelAnimationFrame(frame.current);
    };
  }, []);

  function tilt(event: PointerEvent<HTMLDivElement>) {
    if (
      event.pointerType !== "mouse" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const element = event.currentTarget;
    const bounds = element.getBoundingClientRect();
    const x = Math.max(
      -1,
      Math.min(1, ((event.clientX - bounds.left) / bounds.width) * 2 - 1),
    );
    const y = Math.max(
      -1,
      Math.min(1, ((event.clientY - bounds.top) / bounds.height) * 2 - 1),
    );
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      element.style.setProperty("--heart-tilt-x", `${-y * 5}deg`);
      element.style.setProperty("--heart-tilt-y", `${x * 8}deg`);
    });
  }
  function reset() {
    cancelAnimationFrame(frame.current);
    scene.current?.style.setProperty("--heart-tilt-x", "0deg");
    scene.current?.style.setProperty("--heart-tilt-y", "0deg");
  }
  return (
    <div
      ref={scene}
      className={`dr-animated-heart ${compact ? "is-compact" : ""}`}
      data-motion-active="true"
      aria-hidden="true"
      onPointerMove={tilt}
      onPointerLeave={reset}
      onPointerCancel={reset}
    >
      <span className="dr-heart-glow" />
      <span className="dr-heart-shadow" />
      <div className="dr-heart-tilt">
        <div className="dr-heart-float">
          <Image
            className="dr-heart-image"
            src="/images/anatomical-heart.webp"
            alt=""
            width={440}
            height={440}
            sizes={
              compact
                ? "100px"
                : "(max-width:600px) 112px, (max-width:1050px) 170px, (max-width:1250px) 185px, 220px"
            }
          />
        </div>
      </div>
    </div>
  );
}
