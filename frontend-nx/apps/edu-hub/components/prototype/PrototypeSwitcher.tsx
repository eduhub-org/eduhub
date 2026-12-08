// PROTOTYPE — throwaway switcher for ?variant= UI prototypes. Never ships:
// renders nothing in production builds.
import { FC, useCallback, useEffect } from 'react';
import { useRouter } from 'next/router';

type Props = {
  variants: { key: string; name: string }[];
  param?: string;
};

export const useVariant = (keys: string[], param = 'variant') => {
  const router = useRouter();
  const raw = router.query[param];
  const v = typeof raw === 'string' ? raw.toUpperCase() : keys[0];
  return keys.includes(v) ? v : keys[0];
};

export const PrototypeSwitcher: FC<Props> = ({ variants, param = 'variant' }) => {
  const router = useRouter();
  const keys = variants.map((v) => v.key);
  const current = useVariant(keys, param);
  const index = keys.indexOf(current);

  const go = useCallback(
    (delta: number) => {
      const next = keys[(index + delta + keys.length) % keys.length];
      router.replace({ pathname: router.pathname, query: { ...router.query, [param]: next } }, undefined, {
        shallow: true,
        scroll: false,
      });
    },
    [index, keys, param, router]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable))
        return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  if (process.env.NODE_ENV === 'production') return null;

  const label = variants[index];
  return (
    <div className="fixed bottom-4 left-1/2 z-[9999] flex -translate-x-1/2 items-center gap-3 rounded-full border-2 border-yellow-300 bg-black px-4 py-2 font-mono text-sm text-yellow-300 shadow-2xl">
      <button aria-label="Previous variant" className="px-2 hover:text-white" onClick={() => go(-1)}>
        ←
      </button>
      <span>
        PROTOTYPE · {label.key} ({label.name})
      </span>
      <button aria-label="Next variant" className="px-2 hover:text-white" onClick={() => go(1)}>
        →
      </button>
    </div>
  );
};
