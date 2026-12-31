import { useRef, useEffect, useCallback } from 'react';
import { useThemeColors } from '../theme';
import { shapeAxis } from './joystickCurve';
import { keyTick } from './joystickKeys';
import { tr } from '../i18n';

interface JoystickProps {
  maxLin: number;
  maxAng: number;
  onCmd: (lin: number, ang: number) => void;
  onStop: () => void;
  disabled?: boolean;
}

const SIZE = 200;
const RADIUS = SIZE / 2 - 10;
const STICK_R = 20;

export function Joystick({ maxLin, maxAng, onCmd, onStop, disabled = false }: JoystickProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stickRef = useRef({ x: 0, y: 0 }); // normalized -1..1
  const draggingRef = useRef(false);
  const keysRef = useRef({ w: false, a: false, s: false, d: false, space: false });
  const keyDrivingRef = useRef(false);   // the keys moved the stick on the last tick
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const colors = useThemeColors();
  const colorsRef = useRef(colors);
  colorsRef.current = colors;

  const draw = useCallback(() => {
    const c = colorsRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cx = SIZE / 2;
    const cy = SIZE / 2;

    ctx.clearRect(0, 0, SIZE, SIZE);

    // Outer circle
    ctx.beginPath();
    ctx.arc(cx, cy, RADIUS, 0, Math.PI * 2);
    ctx.strokeStyle = c.border;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = c.padFill;
    ctx.fill();

    // Cross guides
    ctx.strokeStyle = c.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - RADIUS, cy);
    ctx.lineTo(cx + RADIUS, cy);
    ctx.moveTo(cx, cy - RADIUS);
    ctx.lineTo(cx, cy + RADIUS);
    ctx.stroke();

    // Stick
    const sx = cx + stickRef.current.x * RADIUS;
    const sy = cy - stickRef.current.y * RADIUS;

    ctx.beginPath();
    ctx.arc(sx, sy, STICK_R, 0, Math.PI * 2);
    ctx.fillStyle = c.cyan;          // the accent (--primary); red is kept for STOP
    ctx.shadowColor = c.cyan;
    ctx.shadowBlur = 14;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = c.knobEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, []);

  // Normalize canvas coords to -1..1 clamped to unit circle
  const posToStick = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = SIZE / rect.width;
    const scaleY = SIZE / rect.height;
    const rawX = (clientX - rect.left) * scaleX - SIZE / 2;
    const rawY = -((clientY - rect.top) * scaleY - SIZE / 2);
    const len = Math.sqrt(rawX * rawX + rawY * rawY);
    const maxR = RADIUS - STICK_R;
    if (len === 0) {
      stickRef.current = { x: 0, y: 0 };
    } else {
      const scale = Math.min(1, len / maxR);
      stickRef.current = { x: (rawX / len) * scale, y: (rawY / len) * scale };
    }
    draw();
  };

  useEffect(() => {
    draw();
  }, [draw, colors]);   // redraw on theme change

  // When disabled, immediately stop and reset stick
  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;
  useEffect(() => {
    if (disabled) {
      stickRef.current = { x: 0, y: 0 };
      draw();
      onStopRef.current();
    }
  }, [disabled, draw]);

  // Mouse events
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onMouseDown = (e: MouseEvent) => {
      draggingRef.current = true;
      posToStick(e.clientX, e.clientY);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      posToStick(e.clientX, e.clientY);
    };
    const onMouseUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      stickRef.current = { x: 0, y: 0 };
      draw();
      onStop();
    };

    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw, onStop]);

  // Touch events
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      draggingRef.current = true;
      const t = e.touches[0];
      posToStick(t.clientX, t.clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      if (!draggingRef.current) return;
      const t = e.touches[0];
      posToStick(t.clientX, t.clientY);
    };
    const onTouchEnd = (e: TouchEvent) => {
      e.preventDefault();
      draggingRef.current = false;
      stickRef.current = { x: 0, y: 0 };
      draw();
      onStop();
    };

    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: false });

    return () => {
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw, onStop]);

  // Keyboard events
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
      const k = keysRef.current;
      switch (e.key) {
        case 'w': case 'W': case 'ArrowUp':    k.w = true; break;
        case 's': case 'S': case 'ArrowDown':  k.s = true; break;
        case 'a': case 'A': case 'ArrowLeft':  k.a = true; break;
        case 'd': case 'D': case 'ArrowRight': k.d = true; break;
        case ' ': k.space = true; e.preventDefault(); break;
        default: return;
      }
      e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
      const k = keysRef.current;
      switch (e.key) {
        case 'w': case 'W': case 'ArrowUp':    k.w = false; break;
        case 's': case 'S': case 'ArrowDown':  k.s = false; break;
        case 'a': case 'A': case 'ArrowLeft':  k.a = false; break;
        case 'd': case 'D': case 'ArrowRight': k.d = false; break;
        case ' ': k.space = false; break;
        default: return;
      }
    };

    // the window lost focus with a key down: its keyup never comes, so let go of every key
    const onBlur = () => {
      const k = keysRef.current;
      k.w = k.a = k.s = k.d = k.space = false;
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Interval to send commands
  const maxLinRef = useRef(maxLin);
  const maxAngRef = useRef(maxAng);
  maxLinRef.current = maxLin;
  maxAngRef.current = maxAng;

  const onCmdRef = useRef(onCmd);
  onCmdRef.current = onCmd;

  useEffect(() => {
    const interval = setInterval(() => {
      if (disabledRef.current) {
        if (stickRef.current.x !== 0 || stickRef.current.y !== 0) {
          stickRef.current = { x: 0, y: 0 };
          draw();
        }
        return;
      }

      const k = keysRef.current;

      if (k.space) {
        stickRef.current = { x: 0, y: 0 };
        draw();
        onStopRef.current();
        return;
      }

      if (!draggingRef.current) {
        // Keyboard control
        const t = keyTick(k, keyDrivingRef.current);
        keyDrivingRef.current = t.driving;

        if (t.driving) {
          stickRef.current = { x: t.x, y: t.y };
          draw();
        } else if (stickRef.current.x !== 0 || stickRef.current.y !== 0) {
          stickRef.current = { x: 0, y: 0 };
          draw();
        }
        if (t.stop) {           // the last key was released: stop now, not at cmd_timeout
          onStopRef.current();
          return;
        }
      }

      const { x, y } = stickRef.current;
      if (x !== 0 || y !== 0) {
        // dead zone + quadratic curve: small movements drive gently
        const lin = shapeAxis(y) * maxLinRef.current;
        const effLin = Math.abs(y) < 0.2 ? 0 : lin; // spin zone: pure rotation when near-horizontal
        const angSign = effLin < 0 ? 1 : -1;          // reverse ang direction when reversing
        onCmdRef.current(effLin, angSign * shapeAxis(x) * maxAngRef.current);
      }
    }, 80);

    return () => clearInterval(interval);
  }, [draw]);

  return (
    <div
      className="drive-center"
      style={disabled ? { opacity: 0.4, pointerEvents: 'none' } : undefined}
    >
      <canvas
        ref={canvasRef}
        width={SIZE}
        height={SIZE}
        style={{ width: SIZE, height: SIZE, cursor: 'crosshair', display: 'block' }}
      />
      <div className="joystick-hints">
        <span>W↑</span>
        <span>S↓</span>
        <span>A←</span>
        <span>D→</span>
        <span>{tr('Space key: stop')}</span>
      </div>
    </div>
  );
}
