import { Image, type ImageProps } from 'expo-image';
import { useEffect, useState } from 'react';
import { apiImageSource, type ApiImageSource } from '@/lib/api';

export function RemoteImage({ path, alt = '', style, ...rest }: { path: string; alt?: string } & Omit<ImageProps, 'source' | 'alt'>) {
  const [loaded, setLoaded] = useState<{ path: string; source: ApiImageSource | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    apiImageSource(path).then((next) => { if (alive) setLoaded({ path, source: next }); }).catch(() => { if (alive) setLoaded({ path, source: null }); });
    return () => { alive = false; };
  }, [path]);
  const source = path && loaded?.path === path ? loaded.source : null;
  if (!source) return null;
  return <Image source={source} style={style} contentFit="cover" alt={alt} {...rest} />;
}
