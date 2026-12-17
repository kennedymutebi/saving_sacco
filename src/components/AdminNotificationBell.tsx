import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Box,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Popover,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Campaign,
  Forum,
  NotificationsNone,
  VpnKey,
  CheckCircleOutline,
} from '@mui/icons-material';
import { useAdminUnread } from '../context/AdminUnreadContext';
import { tokens } from '../config/theme';

/**
 * Live admin notification bell displaying the real backend unread count
 * (unread member chat messages + open password reset requests) with quick
 * navigation links.
 */
export const AdminNotificationBell: React.FC = () => {
  const navigate = useNavigate();
  const { unreadCount, unreadMessages, openResetRequests, refreshUnread } =
    useAdminUnread();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  const open = Boolean(anchorEl);

  const handleOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
    void refreshUnread();
  };

  const handleClose = () => setAnchorEl(null);

  const goTo = (path: string) => {
    handleClose();
    navigate(path);
  };

  return (
    <>
      <Tooltip
        title={
          unreadCount > 0
            ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`
            : 'No unread notifications'
        }
      >
        <IconButton
          onClick={handleOpen}
          sx={{ color: tokens.color.textMid }}
          aria-label={
            unreadCount > 0
              ? `Notifications (${unreadCount} unread)`
              : 'Notifications'
          }
        >
          <Badge
            badgeContent={unreadCount}
            color="error"
            max={99}
            invisible={unreadCount <= 0}
          >
            <NotificationsNone />
          </Badge>
        </IconButton>
      </Tooltip>

      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              width: 310,
              mt: 1,
              borderRadius: tokens.radius.md,
              border: `1px solid ${tokens.color.border}`,
              boxShadow: tokens.shadow.elevated,
            },
          },
        }}
      >
        <Box sx={{ px: 2, py: 1.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography sx={{ fontWeight: 700, fontSize: '0.9rem', color: tokens.color.textDark }}>
            Notifications
          </Typography>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: unreadCount > 0 ? tokens.color.danger : tokens.color.textMuted }}>
            {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
          </Typography>
        </Box>
        <Divider />

        <List dense disablePadding>
          {unreadMessages > 0 && (
            <ListItemButton onClick={() => goTo('/dashboard/messages')}>
              <ListItemIcon sx={{ minWidth: 36, color: tokens.color.primary }}>
                <Forum fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={`${unreadMessages} unread member message${unreadMessages === 1 ? '' : 's'}`}
                secondary="Open support chat to reply"
                primaryTypographyProps={{ fontSize: '0.84rem', fontWeight: 600 }}
                secondaryTypographyProps={{ fontSize: '0.72rem' }}
              />
            </ListItemButton>
          )}

          {openResetRequests > 0 && (
            <ListItemButton onClick={() => goTo('/dashboard/member-codes')}>
              <ListItemIcon sx={{ minWidth: 36, color: tokens.color.warning }}>
                <VpnKey fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={`${openResetRequests} open password reset request${openResetRequests === 1 ? '' : 's'}`}
                secondary="Issue a 6-digit reset code"
                primaryTypographyProps={{ fontSize: '0.84rem', fontWeight: 600 }}
                secondaryTypographyProps={{ fontSize: '0.72rem' }}
              />
            </ListItemButton>
          )}

          {unreadCount === 0 && (
            <Box sx={{ px: 2, py: 2.5, textAlign: 'center' }}>
              <CheckCircleOutline sx={{ fontSize: 28, color: tokens.color.success, mb: 0.5 }} />
              <Typography sx={{ fontSize: '0.82rem', color: tokens.color.textMid }}>
                No pending member messages or reset requests.
              </Typography>
            </Box>
          )}

          <Divider />
          <ListItemButton onClick={() => goTo('/dashboard/notifications')}>
            <ListItemIcon sx={{ minWidth: 36, color: tokens.color.textMid }}>
              <Campaign fontSize="small" />
            </ListItemIcon>
            <ListItemText
              primary="Send Notification to Members"
              primaryTypographyProps={{ fontSize: '0.82rem', fontWeight: 600 }}
            />
          </ListItemButton>
        </List>
      </Popover>
    </>
  );
};

export default AdminNotificationBell;
