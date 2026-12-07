import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useEscapeKey } from '../utils/uiConstants';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isStandaloneOrAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as Window & { AndroidDownload?: unknown }).AndroidDownload) return true;
  const standaloneMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
  return standaloneMatch || iosStandalone;
}

export const PwaInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneOrAndroidApp());
  const [isIOS, setIsIOS] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    setIsInstalled(isStandaloneOrAndroidApp());
    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEscapeKey(guideOpen, () => setGuideOpen(false));

  if (isInstalled) return null;

  const triggerInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
  };

  if (deferredPrompt) {
    return (
      <button
        type="button"
        onClick={triggerInstall}
        className={
          compact
            ? 'min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0'
            : 'w-full min-h-[44px] px-4 rounded-xl border border-blue-500/30 bg-blue-600/10 text-blue-700 dark:text-blue-300 text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-blue-600/15 transition-colors'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Установить</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setGuideOpen(true)}
        className={
          compact
            ? 'min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0'
            : 'w-full min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors'
        }
      >
        <Share className="w-4 h-4 shrink-0" />
        <span>{isIOS ? 'На экран «Домой»' : 'Установить PWA'}</span>
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuideOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#15171e] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h3 id="pwa-guide-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Установить Cover Studio
              </h3>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Закрыть инструкцию"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-3 space-y-2 text-sm text-zinc-600 dark:text-zinc-300 list-decimal list-inside leading-relaxed">
                <li>
                  Нажмите кнопку <strong>Поделиться</strong> на нижней панели Safari.
                </li>
                <li>
                  Выберите пункт <strong>На экран «Домой»</strong>.
                </li>
                <li>Подтвердите — студия будет открываться как отдельное приложение.</li>
              </ol>
            ) : (
              <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Откройте меню браузера и выберите <strong>Установить приложение</strong> или{' '}
                <strong>Добавить на главный экран</strong>. Все обложки, иконки, док-бар и ZIP работают локально.
              </p>
            )}
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="mt-4 w-full min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              Понятно
            </button>
          </div>
        </div>
      )}
    </>
  );
};
