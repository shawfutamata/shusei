import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { pushApi } from './api';
import { createPushRegistry } from './push-registration';

const pushTokenKey = 'member-hub-expo-push-token';
const registry = createPushRegistry({
  read: () => SecureStore.getItemAsync(pushTokenKey),
  write: (value) => value === null ? SecureStore.deleteItemAsync(pushTokenKey) : SecureStore.setItemAsync(pushTokenKey, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  save: pushApi.save,
  remove: pushApi.remove,
});

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerForPushNotifications(ownerId: string) {
  if (!Device.isDevice) throw new Error('通知の確認には実機が必要です。');
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('requests', {
      name: '関連する案件',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#2563EB',
    });
  }
  let permissions = await Notifications.getPermissionsAsync();
  if (permissions.status !== 'granted') permissions = await Notifications.requestPermissionsAsync();
  if (permissions.status !== 'granted') throw new Error('端末の設定から通知を許可してください。');
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('通知用のアプリ設定が未完了です。');
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await registry.enable(token, Platform.OS, ownerId);
  return token;
}

export const hasRegisteredPushToken = registry.enabled;
export const hasPendingPushRemoval = registry.pending;
export const retryPendingPushRemoval = registry.retry;
export const unregisterPushNotifications = registry.disable;
