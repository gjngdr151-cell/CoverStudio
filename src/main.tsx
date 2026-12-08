import React, { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

import {
  applyDocumentTheme,
  detectSystemDarkTheme,
  parseThemePreference,
  resolveIsDarkTheme,
  subscribeSystemTheme,
} from './utils/theme.ts';
import { THEME_MODE_STORAGE_KEY, readStorage } from './utils/storage.ts';
import { installSliderScrollGuard } from './utils/sliderScrollGuard.ts';

installSliderScrollGuard();

const LiquidArt3DPrototype = lazy(() => import('./components/LiquidArt3DPrototype.tsx'));

function is3DLabRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return hash === '#3d-lab' || params.get('lab') === '3d';
}

const RootRouter: React.FC = () => {
  const [labMode, setLabMode] = useState<boolean>(is3DLabRoute);

  useEffect(() => {
    const sync = () => setLabMode(is3DLabRoute());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  useEffect(() => {
    if (!labMode) return;
    const pref = parseThemePreference(readStorage(THEME_MODE_STORAGE_KEY));
    applyDocumentTheme(resolveIsDarkTheme(pref, detectSystemDarkTheme()), false);
    return subscribeSystemTheme((sysDark) => {
      const currentPref = parseThemePreference(readStorage(THEME_MODE_STORAGE_KEY));
      applyDocumentTheme(resolveIsDarkTheme(currentPref, sysDark), true);
    });
  }, [labMode]);

  if (labMode) {
    return (
      <Suspense
        fallback={
          <div className="min-h-dvh bg-[#f4f5f8] dark:bg-[#090a0d] text-zinc-600 dark:text-zinc-300 flex items-center justify-center text-xs">
            Загрузка раздела «3D-элементы»…
          </div>
        }
      >
        <LiquidArt3DPrototype
          isStandaloneLab
          onExit={() => {
            const url = new URL(window.location.href);
            url.hash = '';
            url.searchParams.delete('lab');
            window.history.replaceState(null, '', url.pathname + url.search);
            setLabMode(false);
          }}
        />
      </Suspense>
    );
  }

  return <App />;
};

createRoot(document.getElementById('root')!).render(<RootRouter />);
