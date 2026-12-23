import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { RemoteImage } from '@/components/remote-image';

export function DetailPhoto({ path }: { path: string }) {
  const [ratio, setRatio] = useState(4 / 3);
  return (
    <RemoteImage
      path={path}
      style={[styles.image, { aspectRatio: ratio }]}
      contentFit="contain"
      alt=""
      onLoad={(event) => {
        const { width, height } = event.source;
        if (width > 0 && height > 0) setRatio(width / height);
      }}
    />
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', borderRadius: 12, backgroundColor: '#E8EEF6' },
});
