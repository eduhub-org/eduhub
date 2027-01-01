import createCache, { EmotionCache } from '@emotion/cache';
import { CacheProvider } from '@emotion/react';
import { FC, MouseEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { CoursePagePart } from '../../CourseContent/coursePageParts';

export type PreviewDevice = 'desktop' | 'phone';

/** The window widths shown. Desktop is just wide enough for the page's two columns, so it stays readable. */
const DEVICE_WIDTH: Record<PreviewDevice, number> = { desktop: 1100, phone: 390 };

/** Kept free above a part scrolled into view. */
const SCROLL_GAP_PX = 32;

// A doctype, or the browser lays the page out in quirks mode.
const EMPTY_DOCUMENT = '<!DOCTYPE html><html><head></head><body></body></html>';

interface FrameDocument {
  document: Document;
  styles: EmotionCache;
}

/** Gives the frame the look of the page around it: its stylesheets and the classes on `html` and `body`. */
const adoptStyles = (frame: Document): Promise<unknown> => {
  frame.documentElement.lang = document.documentElement.lang;
  frame.documentElement.className = document.documentElement.className;
  frame.body.className = document.body.className;
  const sheets = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'), (node) =>
    frame.importNode(node, true)
  );
  const loaded = sheets
    .filter((node) => node.tagName === 'LINK')
    .map(
      (node) => new Promise((resolve) => ['load', 'error'].forEach((event) => node.addEventListener(event, resolve)))
    );
  frame.head.append(...sheets);
  return Promise.all(loaded);
};

const useElementSize = () => {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!element) return;
    const update = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { ref: setElement, ...size };
};

interface PreviewFrameProps {
  /** What the frame shows, for screen readers. */
  title: string;
  device: PreviewDevice;
  /** Outlined and scrolled into view. */
  activePart?: CoursePagePart | null;
  children: ReactNode;
}

/**
 * Shows its children in a window of their own, as wide as a desktop or a phone and scaled to fit. A
 * frame rather than a narrow box, because the page's layout follows the width of the window. The
 * children stay part of this React tree, so they get the same data and contexts as everything else.
 */
export const PreviewFrame: FC<PreviewFrameProps> = ({ title, device, activePart, children }) => {
  const [frame, setFrame] = useState<FrameDocument | null>(null);
  const { ref, width, height } = useElementSize();
  const scale = width ? Math.min(1, width / DEVICE_WIDTH[device]) : 1;
  const isShown = width > 0;

  const handleLoad = useCallback((element: HTMLIFrameElement) => {
    const frameDocument = element.contentDocument;
    if (!frameDocument) return;
    adoptStyles(frameDocument).then(() =>
      // MUI's styles go first, as on the real page, so Tailwind's classes win over them.
      setFrame({
        document: frameDocument,
        styles: createCache({ key: 'preview', container: frameDocument.head, prepend: true }),
      })
    );
  }, []);

  const shownPart = useRef<Element | null>(null);
  useEffect(() => {
    shownPart.current = null;
  }, [activePart, device, isShown]);

  // Follows the children too: a part that was empty only appears with its first words.
  useEffect(() => {
    const view = frame?.document.defaultView;
    const part = activePart && frame?.document.querySelector(`[data-page-part="${activePart}"]`);
    if (!view || !part || !isShown || part === shownPart.current) return;
    shownPart.current = part;
    const { top, bottom } = part.getBoundingClientRect();
    if (top >= 0 && bottom <= view.innerHeight) return;
    // Not scrollIntoView: that would move the form beside the frame as well.
    view.scrollTo({ top: view.scrollY + top - SCROLL_GAP_PX, behavior: 'smooth' });
  }, [frame, activePart, device, isShown, children]);

  // Links would leave the page being edited, or open someone else's.
  const blockLinks = (event: MouseEvent) => {
    if (!(event.target as Element).closest('a')) return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div ref={ref} className="h-full w-full overflow-hidden">
      <iframe
        title={title}
        srcDoc={EMPTY_DOCUMENT}
        onLoad={(event) => handleLoad(event.currentTarget)}
        className="block border-0"
        style={{
          width: DEVICE_WIDTH[device],
          height: height / scale,
          transform: `scale(${scale})`,
          transformOrigin: '0 0',
          // A phone is narrower than the space it is shown in on a desktop.
          marginLeft: Math.max(0, (width - DEVICE_WIDTH[device] * scale) / 2),
        }}
      />
      {frame &&
        createPortal(
          <CacheProvider value={frame.styles}>
            {activePart && (
              <style>{`[data-page-part="${activePart}"]{outline:2px solid var(--eduhub-brand-light);outline-offset:6px;border-radius:4px}`}</style>
            )}
            {/* The links stay links for everyone; only following them is switched off. */}
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
            <div onClickCapture={blockLinks} onAuxClickCapture={blockLinks}>
              {children}
            </div>
          </CacheProvider>,
          frame.document.body
        )}
    </div>
  );
};
