import { FC, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Method } from 'matrix-js-sdk';
import type { MatrixClient } from 'matrix-js-sdk';

import NotificationSnackbar from '../../../common/dialogs/NotificationSnackbar';
import { isSafeImageType, mediaPath, parseMxc } from './media';

interface MatrixImageProps {
  client: MatrixClient;
  /** mxc://server/mediaId */
  mxcUrl: string;
  alt: string;
}

const THUMBNAIL_QUERY = { width: '640', height: '480', method: 'scale' };

/**
 * Media on the homeserver is authenticated (Matrix 1.11): the download needs
 * the access token, which an <img src> cannot send. So the image is fetched
 * through the client, which also refreshes an expired token and retries, and
 * shown from a blob URL.
 */
const fetchMedia = async (client: MatrixClient, mxcUrl: string, kind: 'download' | 'thumbnail'): Promise<Blob> => {
  const parts = parseMxc(mxcUrl);
  if (!parts) throw new Error('Not an mxc URL');
  return client.http.authedRequest<Blob>(
    Method.Get,
    mediaPath(parts, kind),
    kind === 'thumbnail' ? THUMBNAIL_QUERY : undefined,
    undefined,
    { prefix: '/_matrix/client/v1', rawResponseBody: true }
  );
};

/** An m.image message: a thumbnail that opens the full image. */
const MatrixImage: FC<MatrixImageProps> = ({ client, mxcUrl, alt }) => {
  const t = useTranslations('matrixChat');
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    fetchMedia(client, mxcUrl, 'thumbnail')
      .then((blob) => {
        const blobUrl = URL.createObjectURL(blob);
        objectUrl = blobUrl;
        if (cancelled) URL.revokeObjectURL(blobUrl);
        else setThumbnail(blobUrl);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [client, mxcUrl]);

  const openFull = async () => {
    const tab = window.open('', '_blank');
    try {
      const blob = await fetchMedia(client, mxcUrl, 'download');
      // Only real raster images: a blob URL runs with EduHub's origin.
      if (!tab || !isSafeImageType(blob.type)) {
        tab?.close();
        setOpenFailed(true);
        return;
      }
      tab.location.href = URL.createObjectURL(blob);
    } catch {
      tab?.close();
      setOpenFailed(true);
    }
  };

  if (failed) return <span className="italic opacity-80">{t('image_failed')}</span>;
  if (!thumbnail) return <span className="block h-32 w-48 animate-pulse rounded-lg bg-bg-secondary" aria-label={t('image_loading')} />;

  return (
    <>
      <button type="button" onClick={openFull} className="block" title={t('image_open')}>
        {/* eslint-disable-next-line @next/next/no-img-element -- blob URL, not optimisable by next/image */}
        <img src={thumbnail} alt={alt} className="max-h-72 max-w-full rounded-lg" />
      </button>
      <NotificationSnackbar open={openFailed} onClose={() => setOpenFailed(false)} message={t('image_open_failed')} />
    </>
  );
};

export default MatrixImage;
