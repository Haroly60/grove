import '@fontsource-variable/onest';
import './styles/tokens.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { followSystemTheme } from './ui/theme.ts';

void followSystemTheme().catch(() => {
  // Не получилось спросить ОС — остаётся prefers-color-scheme.
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
