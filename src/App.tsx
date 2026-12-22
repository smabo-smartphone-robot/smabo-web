import { useEffect } from 'react';
import { useServer } from './store/useServer';
import { Header } from './components/Header';
import { Toast } from './components/Toast';
import { Workspace } from './workspace/Workspace';
import { useLang } from './i18n';

export default function App() {
  const autoConnect = useServer(s => s.autoConnect);
  const refreshConfigQuietly = useServer(s => s.refreshConfigQuietly);
  // Re-render everything when the language changes (tr() reads it)
  useLang(s => s.lang);

  useEffect(() => {
    autoConnect();
    // smabo-mcu may not be up yet; it sends /config once it reaches the server.
    refreshConfigQuietly();
  }, [autoConnect, refreshConfigQuietly]);   // store actions: the same every render

  return (
    <>
      <Header />
      <Workspace />
      <Toast />
    </>
  );
}
