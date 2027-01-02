import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';
import { RemoteImage } from '@/components/remote-image';
import { profileBackdrop,type ProfileDesign } from '@/constants/profile-design';
import { apiBaseUrl } from '@/lib/api';
import { serviceUrl } from '@/constants/brand';
export function ProfileBackground({design}:{design?:ProfileDesign}){const source=profileBackdrop(design);return source.kind==='member'?<RemoteImage path={source.path} style={StyleSheet.absoluteFill} cachePolicy="none" alt=""/>:<Image source={{uri:(apiBaseUrl||serviceUrl)+source.path}} style={StyleSheet.absoluteFill} contentFit="cover" alt=""/>}
