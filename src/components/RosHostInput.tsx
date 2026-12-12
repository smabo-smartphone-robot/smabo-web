// The address of the outside device smabo-web connects to directly (smabo-ros's
// rosbridge on the PC; the Navigation / Motion Plan tabs use it). Empty means
// smabo-ros.local:9090, the name smabo-ros publishes; a port may be left out (:9090).
import { useServer } from '../store/useServer';
import { DEFAULT_ROS_HOST } from '../store/serverHost';
import { tr } from '../i18n';

export function RosHostInput() {
  const rosHost = useServer(s => s.rosHost);
  const setRosHost = useServer(s => s.setRosHost);
  return (
    <input
      type="text"
      aria-label={tr('Outside device address')}
      value={rosHost}
      onChange={e => setRosHost(e.target.value)}
      placeholder={DEFAULT_ROS_HOST}
      title={tr('The outside device (smabo-ros on a PC). Empty: {host}', { host: DEFAULT_ROS_HOST })}
      style={{ width: 200, fontSize: '.75rem' }}
    />
  );
}
