"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";

export function MeshGradientBg() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const isDark = resolvedTheme === "dark";

    function resize() {
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener("resize", resize);

    // Day mode: light blue, teal, soft pink
    // Night mode: deep blue, purple, dark teal
    const blobBlue = isDark
      ? { r: 30, g: 60, b: 140, alpha: 0.65 }
      : { r: 158, g: 197, b: 240, alpha: 0.72 };
    const blobTeal = isDark
      ? { r: 20, g: 80, b: 100, alpha: 0.5 }
      : { r: 168, g: 230, b: 224, alpha: 0.56 };
    const blobLightBlue = isDark
      ? { r: 50, g: 40, b: 120, alpha: 0.55 }
      : { r: 182, g: 215, b: 242, alpha: 0.62 };
    const blobWarm = isDark
      ? { r: 80, g: 30, b: 90, alpha: 0.4 }
      : { r: 255, g: 200, b: 210, alpha: 0.42 };

    const bgGradient = isDark
      ? "linear-gradient(to bottom, #0a0e1a 0%, #0f1629 22%, #141d3a 45%, #0d1117 65%, #0a0e1a 100%)"
      : "linear-gradient(to bottom, #AFD0F2 0%, #CBE0F6 22%, #F1F7FD 45%, #FFFFFF 65%, #FFFFFF 100%)";

    const startTime = Date.now();

    function getPhases() {
      const elapsed = (Date.now() - startTime) / 1000;
      return {
        p1: (elapsed / 110) * 2 * Math.PI * 20,
        p2: (elapsed / 7) * 2 * Math.PI,
        p3: (elapsed / 85) * 2 * Math.PI * 10,
        p4: (elapsed / 62) * 2 * Math.PI * 10,
      };
    }

    function drawBlob(
      centerX: number,
      centerY: number,
      radius: number,
      color: { r: number; g: number; b: number; alpha: number },
    ) {
      const gradient = ctx!.createRadialGradient(
        centerX,
        centerY,
        0,
        centerX,
        centerY,
        radius,
      );
      gradient.addColorStop(
        0,
        `rgba(${color.r}, ${color.g}, ${color.b}, ${color.alpha})`,
      );
      gradient.addColorStop(1, `rgba(${color.r}, ${color.g}, ${color.b}, 0)`);

      ctx!.beginPath();
      ctx!.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx!.fillStyle = gradient;
      ctx!.fill();
    }

    let animId: number;

    function animate() {
      if (!canvas || !ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const r = Math.max(w, h);

      ctx.clearRect(0, 0, w, h);

      const phases = getPhases();
      const PI = Math.PI;

      drawBlob(
        w * 0.48 + Math.sin(phases.p1) * w * 0.38,
        h * 0.08 + Math.cos(phases.p1 * 1.15) * h * 0.18,
        r * 0.36,
        blobBlue,
      );

      drawBlob(
        w * 0.18 + Math.sin(phases.p2 + PI * 0.55) * w * 0.3,
        h * 0.24 + Math.cos(phases.p2) * h * 0.2,
        r * 0.28,
        blobTeal,
      );

      drawBlob(
        w * 0.82 + Math.sin(phases.p3 + PI * 0.9) * w * -0.34,
        h * 0.12 + Math.cos(phases.p3 * 0.9) * h * 0.18,
        r * 0.3,
        blobLightBlue,
      );

      drawBlob(
        w * 0.58 + Math.sin(phases.p4 + PI * 1.25) * w * 0.28,
        h * 0.34 + Math.cos(phases.p4 * 1.1) * h * 0.16,
        r * 0.26,
        blobWarm,
      );

      animId = requestAnimationFrame(animate);
    }

    animId = requestAnimationFrame(animate);

    // Update CSS gradient when theme changes
    const bgDiv = canvas.previousElementSibling as HTMLElement;
    if (bgDiv) bgDiv.style.background = bgGradient;

    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(animId);
    };
  }, [resolvedTheme]);

  return (
    <div
      className="fixed inset-0 w-full h-full pointer-events-none overflow-hidden"
      style={{ zIndex: 0 }}
    >
      <div
        className="absolute inset-0 transition-all duration-1000"
        style={{
          background:
            resolvedTheme === "dark"
              ? "linear-gradient(to bottom, #0a0e1a 0%, #0f1629 22%, #141d3a 45%, #0d1117 65%, #0a0e1a 100%)"
              : "linear-gradient(to bottom, #AFD0F2 0%, #CBE0F6 22%, #F1F7FD 45%, #FFFFFF 65%, #FFFFFF 100%)",
        }}
      />
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
}
