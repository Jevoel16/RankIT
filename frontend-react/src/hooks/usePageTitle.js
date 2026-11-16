import { useEffect } from 'react';

export function pageTitle(title) {
  return title ? `${title} · RankIT` : 'RankIT';
}

export default function usePageTitle(title) {
  useEffect(() => {
    document.title = pageTitle(title);
  }, [title]);
}
