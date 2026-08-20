import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from "react";
import { Button } from "@/components/ui/button";
import { Eraser } from "lucide-react";

export interface SignaturePadHandle {
  /** Returns a PNG data URL, or null if nothing has been drawn. */
  toDataUrl: () => string | null;
  clear: () => void;
  isEmpty: () => boolean;
}

/**
 * Simple mouse/touch/pen signature capture. Draws at the canvas's native
 * pixel resolution (scaled for devicePixelRatio) so exported signatures
 * stay crisp regardless of display size.
 */
export const SignaturePad = forwardRef<SignaturePadHandle, { className?: string; height?: number }>(
  function SignaturePad({ className, height = 160 }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const drawing = useRef(false);
    const empty = useRef(true);
    const lastPoint = useRef<{ x: number; y: number } | null>(null);
    const [hasStroke, setHasStroke] = useState(false);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ratio = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * ratio;
      canvas.height = rect.height * ratio;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(ratio, ratio);
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#1e293b";
    }, []);

    function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
      const rect = canvasRef.current!.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function start(e: React.PointerEvent<HTMLCanvasElement>) {
      e.preventDefault();
      canvasRef.current?.setPointerCapture(e.pointerId);
      drawing.current = true;
      lastPoint.current = getPoint(e);
    }

    function move(e: React.PointerEvent<HTMLCanvasElement>) {
      if (!drawing.current) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx || !lastPoint.current) return;
      const point = getPoint(e);
      ctx.beginPath();
      ctx.moveTo(lastPoint.current.x, lastPoint.current.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
      lastPoint.current = point;
      if (empty.current) {
        empty.current = false;
        setHasStroke(true);
      }
    }

    function end() {
      drawing.current = false;
      lastPoint.current = null;
    }

    function clear() {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      const ratio = window.devicePixelRatio || 1;
      ctx.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
      empty.current = true;
      setHasStroke(false);
    }

    useImperativeHandle(ref, () => ({
      toDataUrl: () => (empty.current ? null : canvasRef.current?.toDataURL("image/png") ?? null),
      clear,
      isEmpty: () => empty.current,
    }));

    return (
      <div className={className}>
        <div className="relative overflow-hidden rounded-md border border-input bg-white" style={{ height }}>
          <canvas
            ref={canvasRef}
            className="h-full w-full touch-none"
            style={{ height }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerLeave={end}
          />
          {!hasStroke && (
            <div className="pointer-events-none absolute inset-0 flex items-end justify-start p-3">
              <span className="text-xs text-muted-foreground">Sign here</span>
            </div>
          )}
        </div>
        <div className="mt-1.5 flex justify-end">
          <Button type="button" variant="ghost" size="sm" onClick={clear} className="h-7 text-xs text-muted-foreground">
            <Eraser className="mr-1 h-3 w-3" /> Clear
          </Button>
        </div>
      </div>
    );
  },
);
