import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { useRealtime } from '../hooks/useRealtime';
import { notificationsService } from '../services/notificationsService';

export interface AdminUnreadState {
  unreadCount: number;
  unreadMessages: number;
  openResetRequests: number;
  refreshUnread: () => Promise<void>;
}

const DEFAULT_STATE: AdminUnreadState = {
  unreadCount: 0,
  unreadMessages: 0,
  openResetRequests: 0,
  refreshUnread: async () => {},
};

const AdminUnreadContext = createContext<AdminUnreadState>(DEFAULT_STATE);

export const AdminUnreadProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [openResetRequests, setOpenResetRequests] = useState(0);

  const refreshUnread = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const data = await notificationsService.getUnreadCount();
      setUnreadCount(Math.max(0, Number(data.unread_count) || 0));
      setUnreadMessages(Math.max(0, Number(data.unread_messages) || 0));
      setOpenResetRequests(Math.max(0, Number(data.open_reset_requests) || 0));
    } catch {
      // Keep last known count on transient network errors
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      setUnreadMessages(0);
      setOpenResetRequests(0);
      return;
    }
    void refreshUnread();
  }, [isAuthenticated, refreshUnread]);

  useRealtime((event) => {
    if (event.type === 'admin_unread_updated') {
      const d = event.data;
      const total = Math.max(0, Number(d.unread_count) || 0);
      const msgs = Math.max(0, Number(d.unread_messages) || 0);
      const resets = Math.max(0, Number(d.open_reset_requests) || 0);
      setUnreadCount(total);
      setUnreadMessages(msgs);
      setOpenResetRequests(resets);
      return;
    }

    if (
      event.type === 'chat_message_created' &&
      String(event.data.sender_role ?? '').toLowerCase() === 'member'
    ) {
      setUnreadMessages((prev) => prev + 1);
      setUnreadCount((prev) => prev + 1);
      return;
    }

    if (
      event.type === 'chat_messages_read' &&
      String(event.data.reader_role ?? '').toLowerCase() === 'admin'
    ) {
      void refreshUnread();
    }
  });

  return (
    <AdminUnreadContext.Provider
      value={{
        unreadCount,
        unreadMessages,
        openResetRequests,
        refreshUnread,
      }}
    >
      {children}
    </AdminUnreadContext.Provider>
  );
};

export const useAdminUnread = () => useContext(AdminUnreadContext);
