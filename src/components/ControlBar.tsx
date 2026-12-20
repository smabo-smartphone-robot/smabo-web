import { useServer } from '../store/useServer';
import { server } from '../ws/server';
import { tr } from '../i18n';

/** True while another tab drives: this tab's drive and arm controls are off. */
export function useControlLocked(): boolean {
  const control = useServer(s => s.control);
  return !!control && control.holder !== null && !control.you;
}

/**
 * Who drives the robot (the server lets one tab at a time send /cmd_vel and
 * /joint_trajectory). Shows "<name> is driving" with Take over in the other
 * tabs, and Release in the tab that drives. Nothing when the server does not
 * do this or nobody drives (the first tab to move the robot takes control).
 */
export function ControlBar() {
  const control = useServer(s => s.control);
  if (!control || control.holder === null) return null;
  if (control.you) {
    return (
      <div className="control-bar control-bar--you" role="status">
        <span>{tr('You are driving')}{control.holder ? ` (${control.holder})` : ''}</span>
        <button onClick={() => server.releaseControl()}>{tr('Release')}</button>
      </div>
    );
  }
  return (
    <div className="control-bar control-bar--other" role="status">
      <span>
        <b>{control.holder}</b> {tr('is driving. Watching only; STOP still works.')}
      </span>
      <button className="primary" onClick={() => server.claimControl()}>{tr('Take over')}</button>
    </div>
  );
}
