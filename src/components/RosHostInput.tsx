// The rosbridge the Navigation / Motion Plan tabs use (smabo-ros on the PC).
// Empty means the server host in the header (an older setup, where smabo-ros's
// rosbridge was the server). With smabo-app as the server the header points at the phone, so put
// the PC's address here. Start connects to it.
import { useServer } from '../store/useServer';
import { tr } from '../i18n';

export function RosHostInput() {
  const rosHost = useServer(s => s.rosHost);
  const serverHost = useServer(s => s.host);
  const setRosHost = useServer(s => s.setRosHost);
  return (
    <input
      type="text"
      aria-label={tr('ROS host')}
      value={rosHost}
      onChange={e => setRosHost(e.target.value)}
      placeholder={tr('ROS host:port (empty: {host})', { host: serverHost })}
      title={tr('smabo-ros\'s rosbridge (the PC). Empty: the smabo-app host in the header')}
      style={{ width: 200, fontSize: '.75rem' }}
    />
  );
}
