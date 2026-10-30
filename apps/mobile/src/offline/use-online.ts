import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

/** Connected and not known to be cut off from the internet (the outbox uses the same rule). */
export function isOnline(state: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>) {
  return state.isConnected === true && state.isInternetReachable !== false;
}

/**
 * Whether the phone has a connection, from NetInfo. TanStack Query's `onlineManager` is not
 * wired on React Native (it listens to the browser's online/offline events), so a query never
 * pauses by itself offline: a screen that should wait for the network instead of failing reads
 * this and enables its query only when online. Optimistic until NetInfo answers.
 */
export function useIsOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => NetInfo.addEventListener((state) => setOnline(isOnline(state))), []);
  return online;
}
