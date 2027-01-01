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
    // A page's picture never changes: no timed refetch, which would re-download it and remake the address.
    refetchInterval: false,
    retry: false,
  });
  // The address is kept with the bytes it came from, so a page turned to never shows the last page's picture.
  const [made, setMade] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    if (!picture.data) {
      setMade(null);
      return;
    }
    const next = { blob: picture.data, url: URL.createObjectURL(picture.data) };
    setMade(next);
    return () => URL.revokeObjectURL(next.url);
  }, [picture.data]);
  const url = made !== null && made.blob === picture.data ? made.url : null;
  return {
    url,
    isPending: picture.isPending || (picture.data !== undefined && url === null),
    isError: picture.isError,
    error: picture.error,
  };
}
