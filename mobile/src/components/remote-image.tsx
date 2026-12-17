import { Image, type ImageProps } from 'expo-image';
import { useEffect, useState } from 'react';
import { apiImageSource, type ApiImageSource } from '@/lib/api';

export function RemoteImage({ path, style, ...rest }: { path: string } & Omit<ImageProps, 'source'>) {
  const [source, setSource] = useState<ApiImageSource | null>(null);
  useEffect(() => {
    if (!path) { setSource(null); return; }
    let alive = true;
    apiImageSource(path).then((next) => { if (alive) setSource(next); }).catch(() => { if (alive) setSource(null); });
    return () => { alive = false; };
  }, [path]);
  if (!source) return null;
  return <Image source={source} style={style} contentFit="cover" {...rest} />;
}
