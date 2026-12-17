import React, { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from './AuthContext';
import {
  adminRealtimeClient,
  type AdminRealtimeClient,
  type RealtimeConnectionStatus,
} from '../services/realtimeClient';

interface RealtimeContextValue {
  client: AdminRealtimeClient;
  status: RealtimeConnectionStatus;
  isConnected: boolean;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  client: adminRealtimeClient,
  status: 'disconnected',
  isConnected: false,
});

export const RealtimeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [status, setStatus] = useState<RealtimeConnectionStatus>(() =>
    adminRealtimeClient.getStatus()
  );

  useEffect(() => {
    const unsub = adminRealtimeClient.subscribeStatus(setStatus);
    return unsub;
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      adminRealtimeClient.start();
    } else {
      adminRealtimeClient.stop();
    }
    return () => {
      adminRealtimeClient.stop();
    };
  }, [isAuthenticated]);

  return (
    <RealtimeContext.Provider
      value={{
        client: adminRealtimeClient,
        status,
        isConnected: status === 'connected',
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
};

export const useRealtimeContext = () => useContext(RealtimeContext);
