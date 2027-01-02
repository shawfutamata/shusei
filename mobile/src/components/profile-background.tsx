import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';
import { RemoteImage } from '@/components/remote-image';
import { defaultProfileDesign,presetImage,type ProfileDesign } from '@/constants/profile-design';
import { apiBaseUrl } from '@/lib/api';
import { serviceUrl } from '@/constants/brand';
export function ProfileBackground({design}:{design?:ProfileDesign}){const d=design??defaultProfileDesign;if(d.preset==='custom'&&d.backgroundUrl)return <RemoteImage path={d.backgroundUrl} style={StyleSheet.absoluteFill} cachePolicy="none" alt=""/>;return <Image source={{uri:(apiBaseUrl||serviceUrl)+presetImage(d.preset)}} style={StyleSheet.absoluteFill} contentFit="cover" alt=""/>}
