import { useEffect } from 'react';
import { selectRosHost, useServer } from './store/useServer';
import { Header } from './components/Header';
import { Toast } from './components/Toast';
import { Workspace } from './workspace/Workspace';
import { rosClient } from './ros/ros';
import { useLang } from './i18n';

export default function App() {
  const autoConnect = useServer(s => s.autoConnect);
  const refreshConfigQuietly = useServer(s => s.refreshConfigQuietly);
  // Re-render everything when the language changes (tr() reads it)
  useLang(s => s.lang);

  useEffect(() => {
    autoConnect();
    // ROS (rosbridge) too, when it was connected before the reload
    rosClient.restore(selectRosHost(useServer.getState()));
    // ESP32 may not be up yet; it announces /config_url once it reaches the server.
    refreshConfigQuietly();
  }, []);

  return (
    <>
      <Header />
      <Workspace />
      <Toast />
    </>
  );
}
