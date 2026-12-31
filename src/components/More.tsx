import type { ReactNode } from 'react';

// Settings most people never change, folded under one line (progressive disclosure):
// the everyday ones stay in view, the rest opens in place.
export function More({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="more">
      <summary>{label}</summary>
      <div className="more-body">{children}</div>
    </details>
  );
}
