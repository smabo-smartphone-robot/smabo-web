// What the tools may do: for the LLM, and for the apps that use the MCP server,
// which works while the LLM is off. Kept in the hub (/tools/config); each takes
// effect at once.
import React, { useEffect, useState } from 'react';
import { useServer } from '../../store/useServer';
import { getToolPermissions, patchToolPermissions, type ToolPermissions as Permissions } from '../../ws/tools';
import { Details } from '../../components/Details';
import { row } from './draft';
import { tr } from '../../i18n';

export function ToolPermissions() {
  const host = useServer(st => st.host);
  const connected = useServer(st => st.serverInfo !== null);
  const addToast = useServer(st => st.addToast);
  const [cfg, setCfg] = useState<Permissions | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!connected) { setCfg(null); return; }
    let current = true;
    getToolPermissions(host).then(c => { if (current) setCfg(c); })
      .catch(() => { if (current) setCfg(null); }); // an older hub has none
    return () => { current = false; };
  }, [host, connected]);
  if (!cfg) return null;

  const allow = (key: keyof Permissions, label: string, hint: string) =>
    row(label, <input type="checkbox" aria-label={label} checked={cfg[key]} disabled={saving}
      onChange={e => {
        setSaving(true);
        patchToolPermissions(host, { [key]: e.target.checked }).then(setCfg)
          .catch((err: Error) => addToast(tr(err.message), 'err'))
          .finally(() => setSaving(false));
      }} />, hint);
  return (
    <Details id="config.tools">
      <summary>{tr('What the LLM and MCP may do')}</summary>
      <div className="config-section">
        <div className="expr-hint">{tr('These apply to the LLM and to apps that use the MCP server. Turning the LLM off does not change them.')}</div>
        {allow('allow_motion', tr('Move the robot'),
          tr('The LLM can drive (up to 1 m or one turn at a time, slowly) and turn the servos. It does not avoid obstacles, so use it on the floor in an open space, where you can see it. Say "stop", or move the robot from this screen, to stop it. Apps that use the MCP server can move it too.'))}
        {allow('allow_camera', tr('See the camera'),
          tr('When it needs to see, the LLM takes a photo with the phone\'s camera (while the camera is on). The photo is sent to the LLM\'s service. It needs a model that can read images. Apps that use the MCP server can take photos too. It can also read what the image processing (the Vision tab) finds.'))}
        {allow('allow_location', tr('Know the position'),
          tr('The LLM can read the phone\'s GPS position (while the GPS is on). The position is sent to the LLM\'s service. Apps that use the MCP server can read it too.'))}
      </div>
    </Details>
  );
}
