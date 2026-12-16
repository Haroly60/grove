import { useEffect } from 'react';
import { ru } from './i18n/ru.ts';
import { InboxPage } from './pages/InboxPage.tsx';
import { GardenPage } from './pages/GardenPage.tsx';
import { ShopPage } from './pages/ShopPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { Stub } from './pages/Stub.tsx';
import { TasksPage } from './pages/TasksPage.tsx';
import { ProblemsPage } from './pages/ProblemsPage.tsx';
import { StatsPage } from './pages/StatsPage.tsx';
import { TreePage } from './pages/TreePage.tsx';
import { HelpPage } from './pages/HelpPage.tsx';
import { useApp } from './store.ts';
import { Dialogs } from './ui/Dialogs.tsx';
import { ToastHost } from './ui/kit.tsx';
import { Nav } from './ui/Nav.tsx';
import { Panel } from './ui/Panel.tsx';
import { TitleBar } from './ui/TitleBar.tsx';
import { useReminders } from './ui/useReminders.ts';
import { useSync } from './ui/useSync.ts';
import { useBackup } from './ui/useBackup.ts';

export function App() {
  const { page, status, error, load, frame } = useApp();
  useEffect(() => {
    void load();
  }, [load]);
  useReminders();
  useSync();
  useBackup();

  let main;
  if (status === 'error') main = <Stub title={ru.app} text={ru.errors.db(error)} />;
  else if (status === 'loading') main = <main />;
  else if (page === 'tree') main = <TreePage />;
  else if (page === 'garden') main = <GardenPage />;
  else if (page === 'shop') main = <ShopPage />;
  else if (page === 'inbox') main = <InboxPage />;
  else if (page === 'tasks') main = <TasksPage />;
  else if (page === 'problem') main = <ProblemsPage />;
  else if (page === 'stats') main = <StatsPage />;
  else if (page === 'help') main = <HelpPage />;
  else main = <SettingsPage />;
  const panel = status === 'ready' && page === 'tree';

  const cols = panel
    ? 'grid-cols-[220px_minmax(0,1fr)_380px] max-[1100px]:grid-cols-[64px_minmax(0,1fr)_340px]'
    : 'grid-cols-[220px_minmax(0,1fr)] max-[900px]:grid-cols-[64px_minmax(0,1fr)]';
  const grid = (
    <div className={`grid min-h-0 flex-1 ${cols}`}>
      <Nav compact={panel} />
      {main}
      {panel && <Panel />}
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      {frame === 'custom' && <TitleBar cols={cols} panel={panel} />}
      {grid}
      <Dialogs />
      <ToastHost />
    </div>
  );
}
