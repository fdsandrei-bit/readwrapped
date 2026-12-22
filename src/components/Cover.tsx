import { useState } from 'react';

interface Props {
  url: string | null;
  title: string;
  size?: 'sm' | 'md' | 'fill' | 'hero';
}

export function Cover({ url, title, size = 'md' }: Props) {
  const [failed, setFailed] = useState(false);
  const letter = title.trim().charAt(0).toUpperCase() || '?';
  if (!url || failed) {
    return (
      <div className={`cover cover-${size} cover-fallback`} aria-hidden="true">
        {letter}
      </div>
    );
  }
  return <img className={`cover cover-${size}`} src={url} alt="" loading="lazy" onError={() => setFailed(true)} />;
}
