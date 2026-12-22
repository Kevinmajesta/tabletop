import { useEffect, useState, type ComponentType } from 'react';

export function deferredMinigame<Props extends object>(
  importModule: () => Promise<{ default: ComponentType<Props> }>,
) {
  let loaded: ComponentType<Props> | null = null;
  let pending: Promise<void> | null = null;

  function preload(): Promise<void> {
    if (loaded) return Promise.resolve();
    if (pending) return pending;
    pending = importModule().then(
      module => { loaded = module.default; },
      error => {
        pending = null;
        throw error;
      },
    );
    return pending;
  }

  function DeferredMinigame(props: Props) {
    const [Component, setComponent] = useState(() => loaded);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
      if (Component) return;
      let active = true;
      setFailed(false);
      void preload().then(
        () => { if (active) setComponent(() => loaded); },
        () => { if (active) setFailed(true); },
      );
      return () => { active = false; };
    }, [Component, attempt]);

    if (Component) return <Component {...props} />;
    return (
      <div role={failed ? 'alert' : 'status'}>
        {failed ? (
          <>
            <p>Minigame belum berhasil dimuat. Periksa koneksi lalu coba lagi.</p>
            <button type="button" onClick={() => setAttempt(value => value + 1)}>
              Coba muat lagi
            </button>
          </>
        ) : <p>Memuat minigame…</p>}
      </div>
    );
  }

  return Object.assign(DeferredMinigame, { preload });
}
