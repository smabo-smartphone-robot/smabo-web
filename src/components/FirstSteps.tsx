import { Check } from 'lucide-react';
import { tr, useLang } from '../i18n';
import { guideUrl } from './guideUrl';

export interface Step {
  done: boolean;
  title: string;
  hint: string;
  /** the site guide that shows how (a path under /guides/) */
  guide?: string;
}

// What to do next, as numbered steps, where a tab would otherwise only say "not received".
// The first step not done is the one to do now; the ones after it wait.
export function FirstSteps({ steps }: { steps: Step[] }) {
  const lang = useLang(s => s.lang);
  const now = steps.findIndex(s => !s.done);
  if (now < 0) return null;
  return (
    <ol className="first-steps" aria-label={tr('First steps')}>
      {steps.map((s, i) => {
        const state = s.done ? 'done' : i === now ? 'now' : 'later';
        return (
          <li key={s.title} className={`first-step first-step--${state}`}>
            <span className="first-step-k" aria-hidden>{s.done ? <Check size={13} strokeWidth={2.25} /> : i + 1}</span>
            <div>
              <div className="first-step-title">{s.title}</div>
              {state === 'now' && (
                <>
                  <div className="first-step-hint">{s.hint}</div>
                  {s.guide && (
                    <a className="first-step-guide" href={guideUrl(s.guide, lang)} target="_blank" rel="noreferrer">
                      {tr('Open the guide')}
                    </a>
                  )}
                </>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
