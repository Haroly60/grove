import { useEffect } from 'react';
import { ru } from './i18n/ru.ts';
import { Stub } from './pages/Stub.tsx';
import { TreePage } from './pages/TreePage.tsx';
import { useApp } from './store.ts';
import { Nav } from './ui/Nav.tsx';

export function App() {
  const { page, status, error, load } = useApp();
  useEffect(() => {
    void load();
  }, [load]);

  let main;
  if (status === 'error') main = <Stub title={ru.app} text={ru.errors.db(error)} />;
  else if (status === 'loading') main = <main />;
  else if (page === 'tree') main = <TreePage />;
  else main = <Stub title={page === 'settings' ? ru.nav.settings : ru.nav[page]} text={ru.stub[page]} />;

  return (
    <div className="grid h-full grid-cols-[220px_minmax(0,1fr)_380px] max-[1100px]:grid-cols-[64px_minmax(0,1fr)_340px]">
      <Nav />
      {main}
      <aside className="bg-panel" />
    </div>
  );
}
