import {
  Battery, BatteryFull, BatteryLow, BatteryMedium, Clock, Dice5, Eye, Plug, Power, RotateCcw, RotateCw,
  TriangleAlert, Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

// One widely used line-icon set (Lucide) for every mark in the app, in place of emoji:
// emoji look different on every OS and do not follow the theme colours.
// Each kind has one colour, so the same thing looks the same in every tab.
const KINDS = {
  off: { icon: Power, color: 'var(--dim)' },          // a part turned off in the Config tab
  random: { icon: Dice5, color: 'var(--orange)' },    // random motion moves it
  vision: { icon: Eye, color: 'var(--info)' },        // vision is moving it
  warn: { icon: TriangleAlert, color: 'var(--orange)' }, // e.g. changing it restarts smabo-mcu
  charging: { icon: Zap, color: 'var(--orange)' },
  command: { icon: Plug, color: 'var(--text)' },      // another program commands it (LLM, ROS …)
  clock: { icon: Clock, color: 'currentColor' },      // time until something happens
  ccw: { icon: RotateCcw, color: 'currentColor' },
  cw: { icon: RotateCw, color: 'currentColor' },
} satisfies Record<string, { icon: LucideIcon; color: string }>;

export type StatusKind = keyof typeof KINDS;

const STROKE = 1.75; // a little lighter than Lucide's 2, to sit with the Geist text

export function StatusIcon({ kind, size = 14, label }: { kind: StatusKind; size?: number; label?: string }) {
  const { icon: I, color } = KINDS[kind];
  return <I className="status-icon" size={size} color={color} strokeWidth={STROKE}
    aria-label={label} aria-hidden={label ? undefined : true} />;
}

// battery level as a picture: full, medium, low, empty
export function BatteryIcon({ percent, size = 14 }: { percent: number | null; size?: number }) {
  const I = percent === null ? BatteryMedium
    : percent >= 80 ? BatteryFull : percent >= 40 ? BatteryMedium : percent >= 10 ? BatteryLow : Battery;
  const color = percent !== null && percent < 20 ? 'var(--accent)' : 'currentColor';
  return <I className="status-icon" size={size} color={color} strokeWidth={STROKE} aria-hidden />;
}
