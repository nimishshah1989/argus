import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pagePicture } from './api.js';

/**
 * A manual page's picture as an address an <img> can show. The bytes are cached and shared; each view makes its own
 * address from them and frees it when it closes, so a preview closing never breaks the full page opened from it.
 */
export function usePagePicture(documentId: string, page: number) {
  const picture = useQuery({
    queryKey: ['manual-picture', documentId, page],
    queryFn: () => pagePicture(documentId, page),
    staleTime: Infinity,
    retry: false,
  });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!picture.data) {
      setUrl(null);
      return;
    }
    const made = URL.createObjectURL(picture.data);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [picture.data]);
  return {
    url,
    isPending: picture.isPending || (picture.data !== undefined && url === null),
    isError: picture.isError,
    error: picture.error,
  };
}
