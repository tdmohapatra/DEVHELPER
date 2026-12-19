import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ResizableSplitPane({
  left,
  right,
  initialLeftPct = 45,
  minPct = 20,
  maxPct = 80,
  className,
}: {
  left: ReactNode;
  right: ReactNode;
  initialLeftPct?: number;
  minPct?: number;
  maxPct?: number;
  className?: string;
}) {
  const [leftPct, setLeftPct] = useState(initialLeftPct);
  const containerRef = useRef<HTMLDivElement>(null);

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const onMove = (ev: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setLeftPct(Math.max(minPct, Math.min(maxPct, Math.round(pct))));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <div ref={containerRef} className={cn("flex h-full min-h-0 w-full overflow-hidden", className)}>
      <div className="min-w-0 overflow-auto" style={{ width: `${leftPct}%` }}>
        {left}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        onMouseDown={startDrag}
        className="w-1.5 shrink-0 cursor-col-resize bg-border/60 transition-colors hover:bg-primary/60"
        title="Drag to resize"
      />
      <div className="min-w-0 flex-1 overflow-auto">{right}</div>
    </div>
  );
}
