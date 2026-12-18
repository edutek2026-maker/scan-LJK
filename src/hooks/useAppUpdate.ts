import {useCallback, useEffect, useRef, useState} from 'react';
import {useRegisterSW} from 'virtual:pwa-register/react';

export type UpdateCheckStatus = 'idle' | 'checking' | 'up_to_date' | 'update_ready' | 'offline';

export function useAppUpdate() {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [lastCheckStatus, setLastCheckStatus] = useState<UpdateCheckStatus>('idle');
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        registrationRef.current = registration;
        if (registration.waiting) {
          setNeedRefresh(true);
          setLastCheckStatus('update_ready');
        }
      }
    },
  });

  useEffect(() => {
    if (needRefresh) {
      setLastCheckStatus('update_ready');
      setBannerDismissed(false);
    }
  }, [needRefresh]);

  const checkForUpdates = useCallback(async (silent = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (!silent) {
        setLastCheckStatus('offline');
      }
      return;
    }

    if (!silent) {
      setIsChecking(true);
      setLastCheckStatus('checking');
    }

    try {
      let reg = registrationRef.current;
      if (!reg && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        reg = (await navigator.serviceWorker.getRegistration()) ?? null;
        if (reg) {
          registrationRef.current = reg;
        }
      }

      if (reg) {
        await reg.update();

        // Give an installing worker a short moment to transition if just discovered
        if (reg.installing) {
          await new Promise<void>((resolve) => {
            const worker = reg!.installing;
            if (!worker) {
              resolve();
              return;
            }
            const timer = window.setTimeout(resolve, 2500);
            worker.addEventListener('statechange', () => {
              if (worker.state === 'installed' || worker.state === 'redundant') {
                window.clearTimeout(timer);
                resolve();
              }
            });
          });
        }

        if (reg.waiting) {
          setNeedRefresh(true);
          setLastCheckStatus('update_ready');
        } else if (!silent) {
          setLastCheckStatus((prev) => (prev === 'update_ready' ? 'update_ready' : 'up_to_date'));
        }
      } else if (!silent) {
        setLastCheckStatus('up_to_date');
      }

      if (!silent) {
        setLastCheckedAt(Date.now());
      }
    } catch {
      if (!silent) {
        setLastCheckStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'up_to_date');
      }
    } finally {
      if (!silent) {
        setIsChecking(false);
      }
    }
  }, [setNeedRefresh]);

  useEffect(() => {
    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates(true);
      }
    };

    const handleOnline = () => {
      void checkForUpdates(true);
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    const intervalId = window.setInterval(() => void checkForUpdates(true), 10 * 60 * 1000);

    // Run a silent initial check shortly after launch
    const startupTimer = window.setTimeout(() => void checkForUpdates(true), 1500);

    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      window.clearInterval(intervalId);
      window.clearTimeout(startupTimer);
    };
  }, [checkForUpdates]);

  const applyUpdate = useCallback(async () => {
    setIsUpdating(true);
    try {
      await updateServiceWorker(true);
    } finally {
      window.setTimeout(() => setIsUpdating(false), 3000);
    }
  }, [updateServiceWorker]);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
  }, []);

  return {
    needRefresh,
    isChecking,
    isUpdating,
    bannerDismissed,
    lastCheckStatus,
    lastCheckedAt,
    checkForUpdates,
    applyUpdate,
    dismissBanner,
  };
}
