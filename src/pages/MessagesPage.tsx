import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Box,
  Card,
  Typography,
  TextField,
  InputAdornment,
  Button,
  Chip,
  Avatar,
  Alert,
  CircularProgress,
  IconButton,
  Divider,
  List,
  ListItemButton,
  Badge,
} from '@mui/material';
import {
  Forum,
  Search,
  Refresh,
  Send,
  ArrowBack,
  ChatBubbleOutline,
  ChevronLeft,
  ChevronRight,
  MarkChatUnread,
  Done,
  DoneAll,
} from '@mui/icons-material';
import { formatToastError, notify } from '../utils/toast';
import { tokens, avatarColor } from '../config/theme';
import {
  messagesService,
  type AdminConversationSummary,
  type AdminChatMessage,
} from '../services/messagesService';
import { useRealtime } from '../hooks/useRealtime';
import { useAdminUnread } from '../context/AdminUnreadContext';

const MAX_REPLY_LENGTH = 2000;
const CONVERSATIONS_PAGE_SIZE = 20;
const MESSAGES_PAGE_SIZE = 30;

const inputSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: tokens.radius.md,
    bgcolor: tokens.color.surface,
    '& fieldset': { borderColor: tokens.color.border },
    '&:hover fieldset': { borderColor: tokens.color.primaryLight },
    '&.Mui-focused fieldset': { borderColor: tokens.color.primary, borderWidth: 2 },
  },
  '& .MuiInputLabel-root.Mui-focused': { color: tokens.color.primary },
};

const getInitials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || '?';

const formatTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatRelativeOrDate = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return formatTime(iso);
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const sortMessagesChronologically = (list: AdminChatMessage[]): AdminChatMessage[] => {
  const byId = new Map<string, AdminChatMessage>();
  for (const msg of list) {
    byId.set(msg.id, msg);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const tA = new Date(a.created_at).getTime();
    const tB = new Date(b.created_at).getTime();
    if (!Number.isNaN(tA) && !Number.isNaN(tB) && tA !== tB) {
      return tA - tB;
    }
    return a.id.localeCompare(b.id);
  });
};

export default function MessagesPage() {
  const { refreshUnread } = useAdminUnread();
  // Conversations inbox state
  const [conversations, setConversations] = useState<AdminConversationSummary[]>([]);
  const [convCount, setConvCount] = useState(0);
  const [convPage, setConvPage] = useState(1);
  const [convHasNext, setConvHasNext] = useState(false);
  const [convHasPrev, setConvHasPrev] = useState(false);
  const [convLoading, setConvLoading] = useState(true);
  const [convError, setConvError] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');

  // Selected member & thread state
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);
  const [threadMemberName, setThreadMemberName] = useState('');
  const [threadMembershipId, setThreadMembershipId] = useState('');
  const [messages, setMessages] = useState<AdminChatMessage[]>([]);
  const [threadPage, setThreadPage] = useState(1);
  const [threadHasNext, setThreadHasNext] = useState(false);
  const [threadLoading, setThreadLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);

  // Reply composer state
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const activeRequestIdRef = useRef(0);

  const loadConversations = useCallback(async (page: number = 1) => {
    try {
      setConvLoading(true);
      setConvError(null);
      const data = await messagesService.listConversations(page, CONVERSATIONS_PAGE_SIZE);
      setConversations(Array.isArray(data.results) ? data.results : []);
      setConvCount(data.count ?? 0);
      setConvPage(data.page ?? page);
      setConvHasNext(Boolean(data.next));
      setConvHasPrev(Boolean(data.previous));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load conversations';
      setConvError(message);
    } finally {
      setConvLoading(false);
    }
  }, []);

  const loadThread = useCallback(
    async (memberId: number, page: number = 1, append: boolean = false) => {
      const reqId = ++activeRequestIdRef.current;
      try {
        if (append) {
          setLoadingMore(true);
        } else {
          setThreadLoading(true);
          setThreadError(null);
        }

        const data = await messagesService.getConversationThread(
          memberId,
          page,
          MESSAGES_PAGE_SIZE
        );

        if (reqId !== activeRequestIdRef.current) return;

        setThreadMemberName(data.member_name);
        setThreadMembershipId(data.membership_id);
        setThreadPage(data.page ?? page);
        setThreadHasNext(Boolean(data.next));

        const incoming = Array.isArray(data.messages) ? data.messages : [];
        setMessages((prev) =>
          append
            ? sortMessagesChronologically([...prev, ...incoming])
            : sortMessagesChronologically(incoming)
        );

        // Clear unread badge in inbox list when thread is opened
        setConversations((prev) =>
          prev.map((c) => (c.member_id === memberId ? { ...c, unread_count: 0 } : c))
        );
        void refreshUnread();
      } catch (err) {
        if (reqId !== activeRequestIdRef.current) return;
        const message = formatToastError(err, 'Could not load conversation.');
        setThreadError(message);
        if (append) {
          notify.error(message);
        }
      } finally {
        if (reqId === activeRequestIdRef.current) {
          setThreadLoading(false);
          setLoadingMore(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    loadConversations(1);
  }, [loadConversations]);

  // Live incoming messages and read receipts over WebSocket (or updated_since fallback)
  useRealtime((event) => {
    if (event.type === 'chat_messages_read') {
      const msgMemberId = Number(event.data.member_id);
      const readerRole = String(event.data.reader_role ?? '').toLowerCase();
      if (!msgMemberId) return;
      if (readerRole === 'member' && selectedMemberId === msgMemberId) {
        setMessages((prev) =>
          prev.map((m) => (m.sender_role === 'admin' ? { ...m, is_read: true } : m))
        );
      } else if (readerRole === 'admin') {
        setConversations((prev) =>
          prev.map((c) =>
            c.member_id === msgMemberId ? { ...c, unread_count: 0 } : c
          )
        );
      }
      return;
    }
    if (event.type !== 'chat_message_created') return;
    const d = event.data;
    const msgMemberId = Number(d.member_id);
    const msgId = String(d.id ?? '');
    const msgText = String(d.text ?? '');
    if (!msgMemberId || !msgId || !msgText) return;

    const senderRole: 'member' | 'admin' =
      String(d.sender_role ?? '').toLowerCase() === 'admin' ? 'admin' : 'member';
    const createdAt =
      typeof d.created_at === 'string' && d.created_at
        ? d.created_at
        : new Date().toISOString();
    const dateLabel =
      typeof d.date_label === 'string' && d.date_label ? d.date_label : 'Today';

    const incomingMsg: AdminChatMessage = {
      id: msgId,
      text: msgText,
      sender_role: senderRole,
      sender_id:
        d.sender_id != null && !Number.isNaN(Number(d.sender_id))
          ? Number(d.sender_id)
          : null,
      sender_name:
        typeof d.sender_name === 'string' && d.sender_name
          ? d.sender_name
          : senderRole === 'admin'
            ? 'Admin'
            : String(d.member_name ?? 'Member'),
      is_read: Boolean(d.is_read),
      date_label: dateLabel,
      created_at: createdAt,
    };

    const isOpenThread = selectedMemberId === msgMemberId;
    if (isOpenThread) {
      setMessages((prev) => sortMessagesChronologically([...prev, incomingMsg]));
    }

    setConversations((prev) => {
      const existing = prev.find((c) => c.member_id === msgMemberId);
      const nextUnread =
        senderRole === 'member' && !isOpenThread
          ? (existing?.unread_count ?? 0) + 1
          : isOpenThread
            ? 0
            : (existing?.unread_count ?? 0);

      const updated: AdminConversationSummary = existing
        ? {
            ...existing,
            unread_count: nextUnread,
            last_message_preview: msgText.slice(0, 120),
            last_message_sender: senderRole,
            last_message_at: createdAt,
          }
        : {
            member_id: msgMemberId,
            membership_id: String(d.membership_id ?? ''),
            member_name: String(d.member_name ?? 'Member'),
            unread_count: nextUnread,
            last_message_preview: msgText.slice(0, 120),
            last_message_sender: senderRole,
            last_message_at: createdAt,
          };

      return [updated, ...prev.filter((c) => c.member_id !== msgMemberId)];
    });
  });

  useEffect(() => {
    if (!threadLoading && !loadingMore && messages.length > 0 && threadPage === 1) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, threadLoading, loadingMore, threadPage]);

  const handleSelectConversation = (conv: AdminConversationSummary) => {
    setSelectedMemberId(conv.member_id);
    setThreadMemberName(conv.member_name);
    setThreadMembershipId(conv.membership_id);
    setReplyText('');
    setReplyError(null);
    loadThread(conv.member_id, 1, false);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedMemberId === null) return;

    const trimmed = replyText.trim();
    if (!trimmed) {
      setReplyError('Please enter a reply message.');
      return;
    }
    if (trimmed.length > MAX_REPLY_LENGTH) {
      setReplyError(`Reply must be ${MAX_REPLY_LENGTH} characters or fewer.`);
      return;
    }

    try {
      setSending(true);
      setReplyError(null);

      const created = await messagesService.replyToConversation(selectedMemberId, trimmed);
      setMessages((prev) => sortMessagesChronologically([...prev, created]));
      setReplyText('');

      setConversations((prev) => {
        const existing = prev.find((c) => c.member_id === selectedMemberId);
        if (!existing) return prev;
        const updated: AdminConversationSummary = {
          ...existing,
          unread_count: 0,
          last_message_preview: created.text.slice(0, 120),
          last_message_sender: 'admin',
          last_message_at: created.created_at,
        };
        return [updated, ...prev.filter((c) => c.member_id !== selectedMemberId)];
      });

      notify.success('Reply sent');
    } catch (err) {
      const message = formatToastError(err, 'Could not send reply.');
      setReplyError(message);
      notify.error(message);
    } finally {
      setSending(false);
    }
  };

  const filteredConversations = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.member_name.toLowerCase().includes(q) ||
        c.membership_id.toLowerCase().includes(q) ||
        c.last_message_preview.toLowerCase().includes(q)
    );
  }, [conversations, filterText]);

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0),
    [conversations]
  );

  const handleRefresh = () => {
    loadConversations(convPage);
    if (selectedMemberId !== null) {
      loadThread(selectedMemberId, 1, false);
    }
  };

  return (
    <Box sx={{ width: '100%', fontFamily: tokens.font.base }}>
      {/* Header */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 2,
          mb: 3,
        }}
      >
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Typography
              variant="h5"
              sx={{ fontWeight: 800, color: tokens.color.textDark, letterSpacing: '-0.02em' }}
            >
              Messages
            </Typography>
            {totalUnread > 0 && (
              <Chip
                icon={<MarkChatUnread sx={{ fontSize: 16 }} />}
                label={`${totalUnread} unread`}
                size="small"
                sx={{
                  bgcolor: tokens.color.primaryPale,
                  color: tokens.color.primary,
                  fontWeight: 700,
                }}
              />
            )}
          </Box>
          <Typography variant="body2" sx={{ color: tokens.color.textMid, mt: 0.5 }}>
            View and reply to member support threads from the mobile app (&ldquo;Talk to us&rdquo;).
            Replies automatically send an in-app alert notification.
          </Typography>
        </Box>

        <Button
          variant="outlined"
          startIcon={<Refresh />}
          onClick={handleRefresh}
          disabled={convLoading || threadLoading}
          sx={{
            borderColor: tokens.color.border,
            color: tokens.color.primary,
            borderRadius: tokens.radius.md,
            '&:hover': {
              borderColor: tokens.color.primary,
              bgcolor: tokens.color.primaryPale,
            },
          }}
        >
          Refresh
        </Button>
      </Box>

      {/* Split-Pane Inbox & Thread */}
      <Card
        sx={{
          border: `1px solid ${tokens.color.border}`,
          boxShadow: tokens.shadow.card,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '340px 1fr' },
          minHeight: 560,
          maxHeight: { md: '72vh' },
          overflow: 'hidden',
        }}
      >
        {/* Left Pane: Conversations List */}
        <Box
          sx={{
            display: { xs: selectedMemberId !== null ? 'none' : 'flex', md: 'flex' },
            flexDirection: 'column',
            borderRight: { md: `1px solid ${tokens.color.border}` },
            bgcolor: tokens.color.surface,
            minHeight: 0,
          }}
        >
          <Box sx={{ p: 2, borderBottom: `1px solid ${tokens.color.border}`, bgcolor: tokens.color.surfaceAlt }}>
            <TextField
              fullWidth
              size="small"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter conversations..."
              sx={inputSx}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search sx={{ color: tokens.color.textMuted, fontSize: 19 }} />
                  </InputAdornment>
                ),
              }}
            />
            <Typography variant="caption" sx={{ color: tokens.color.textMuted, display: 'block', mt: 1 }}>
              {convLoading
                ? 'Loading conversations...'
                : `${convCount} total conversation${convCount === 1 ? '' : 's'}`}
            </Typography>
          </Box>

          <Box sx={{ flex: 1, overflowY: 'auto' }}>
            {convError && (
              <Box sx={{ p: 2 }}>
                <Alert
                  severity="error"
                  sx={{ borderRadius: tokens.radius.md }}
                  action={
                    <Button color="inherit" size="small" onClick={() => loadConversations(convPage)}>
                      Retry
                    </Button>
                  }
                >
                  {convError}
                </Alert>
              </Box>
            )}

            {convLoading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                <CircularProgress size={28} sx={{ color: tokens.color.primary }} />
              </Box>
            ) : filteredConversations.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6, px: 3 }}>
                <Forum sx={{ fontSize: 42, color: tokens.color.textMuted, mb: 1 }} />
                <Typography variant="subtitle1" sx={{ fontWeight: 700, color: tokens.color.textDark }}>
                  No conversations found
                </Typography>
                <Typography variant="body2" sx={{ color: tokens.color.textMid, mt: 0.5 }}>
                  {filterText.trim()
                    ? 'No loaded threads match your filter.'
                    : 'Member messages sent from the mobile app will appear here.'}
                </Typography>
              </Box>
            ) : (
              <List disablePadding>
                {filteredConversations.map((conv, idx) => {
                  const isSelected = conv.member_id === selectedMemberId;
                  return (
                    <React.Fragment key={conv.member_id}>
                      <ListItemButton
                        selected={isSelected}
                        onClick={() => handleSelectConversation(conv)}
                        sx={{
                          py: 1.75,
                          px: 2,
                          alignItems: 'flex-start',
                          gap: 1.5,
                          bgcolor: isSelected ? tokens.color.primaryPale : 'transparent',
                          '&.Mui-selected': {
                            bgcolor: tokens.color.primaryPale,
                            '&:hover': { bgcolor: tokens.color.primaryPale },
                          },
                          '&:hover': { bgcolor: tokens.color.surfaceAlt },
                        }}
                      >
                        <Badge
                          badgeContent={conv.unread_count}
                          color="primary"
                          invisible={conv.unread_count <= 0}
                          sx={{
                            '& .MuiBadge-badge': {
                              bgcolor: tokens.color.primary,
                              color: '#fff',
                              fontWeight: 700,
                              fontSize: '0.68rem',
                            },
                          }}
                        >
                          <Avatar
                            sx={{
                              width: 40,
                              height: 40,
                              bgcolor: avatarColor(idx),
                              fontSize: '0.85rem',
                              fontWeight: 700,
                            }}
                          >
                            {getInitials(conv.member_name)}
                          </Avatar>
                        </Badge>

                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Box
                            sx={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'baseline',
                              gap: 1,
                            }}
                          >
                            <Typography
                              noWrap
                              sx={{
                                fontWeight: conv.unread_count > 0 ? 800 : 600,
                                fontSize: '0.9rem',
                                color: tokens.color.textDark,
                              }}
                            >
                              {conv.member_name}
                            </Typography>
                            <Typography
                              variant="caption"
                              sx={{ color: tokens.color.textMuted, flexShrink: 0 }}
                            >
                              {formatRelativeOrDate(conv.last_message_at)}
                            </Typography>
                          </Box>

                          <Typography
                            variant="caption"
                            sx={{
                              fontFamily: 'monospace',
                              color: tokens.color.primary,
                              fontWeight: 600,
                              display: 'block',
                            }}
                          >
                            {conv.membership_id}
                          </Typography>

                          <Typography
                            noWrap
                            variant="body2"
                            sx={{
                              color:
                                conv.unread_count > 0 ? tokens.color.textDark : tokens.color.textMid,
                              fontWeight: conv.unread_count > 0 ? 600 : 400,
                              fontSize: '0.82rem',
                              mt: 0.25,
                            }}
                          >
                            {conv.last_message_sender === 'admin' ? 'You: ' : ''}
                            {conv.last_message_preview}
                          </Typography>
                        </Box>
                      </ListItemButton>
                      <Divider component="li" sx={{ borderColor: tokens.color.border }} />
                    </React.Fragment>
                  );
                })}
              </List>
            )}
          </Box>

          {/* Inbox Pagination */}
          {(convHasPrev || convHasNext) && (
            <Box
              sx={{
                p: 1.25,
                borderTop: `1px solid ${tokens.color.border}`,
                bgcolor: tokens.color.surfaceAlt,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Button
                size="small"
                startIcon={<ChevronLeft />}
                disabled={!convHasPrev || convLoading}
                onClick={() => loadConversations(convPage - 1)}
                sx={{ color: tokens.color.primary }}
              >
                Prev
              </Button>
              <Typography variant="caption" sx={{ color: tokens.color.textMid, fontWeight: 600 }}>
                Page {convPage}
              </Typography>
              <Button
                size="small"
                endIcon={<ChevronRight />}
                disabled={!convHasNext || convLoading}
                onClick={() => loadConversations(convPage + 1)}
                sx={{ color: tokens.color.primary }}
              >
                Next
              </Button>
            </Box>
          )}
        </Box>

        {/* Right Pane: Active Thread */}
        <Box
          sx={{
            display: { xs: selectedMemberId === null ? 'none' : 'flex', md: 'flex' },
            flexDirection: 'column',
            bgcolor: tokens.color.bg,
            minHeight: 0,
          }}
        >
          {selectedMemberId === null ? (
            <Box
              sx={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                p: 4,
                textAlign: 'center',
              }}
            >
              <ChatBubbleOutline sx={{ fontSize: 56, color: tokens.color.primaryLight, mb: 1.5 }} />
              <Typography variant="h6" sx={{ fontWeight: 700, color: tokens.color.textDark }}>
                Select a conversation
              </Typography>
              <Typography variant="body2" sx={{ color: tokens.color.textMid, mt: 0.5, maxWidth: 360 }}>
                Choose a member thread from the inbox on the left to read their messages and send a
                reply.
              </Typography>
            </Box>
          ) : (
            <>
              {/* Thread Header */}
              <Box
                sx={{
                  px: 2.5,
                  py: 1.75,
                  bgcolor: tokens.color.surface,
                  borderBottom: `1px solid ${tokens.color.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
                  <IconButton
                    size="small"
                    onClick={() => setSelectedMemberId(null)}
                    aria-label="Back to inbox"
                    sx={{ display: { xs: 'inline-flex', md: 'none' }, color: tokens.color.primary }}
                  >
                    <ArrowBack fontSize="small" />
                  </IconButton>
                  <Avatar
                    sx={{
                      width: 38,
                      height: 38,
                      bgcolor: tokens.color.primary,
                      fontSize: '0.85rem',
                      fontWeight: 700,
                    }}
                  >
                    {getInitials(threadMemberName)}
                  </Avatar>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      noWrap
                      sx={{ fontWeight: 700, color: tokens.color.textDark, lineHeight: 1.2 }}
                    >
                      {threadMemberName}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{ fontFamily: 'monospace', color: tokens.color.primary, fontWeight: 600 }}
                    >
                      {threadMembershipId}
                    </Typography>
                  </Box>
                </Box>

                <IconButton
                  size="small"
                  onClick={() => loadThread(selectedMemberId, 1, false)}
                  disabled={threadLoading}
                  aria-label="Reload thread"
                  sx={{ color: tokens.color.primary }}
                >
                  <Refresh fontSize="small" />
                </IconButton>
              </Box>

              {/* Thread Messages */}
              <Box
                sx={{
                  flex: 1,
                  overflowY: 'auto',
                  px: { xs: 2, sm: 3 },
                  py: 2.5,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1.5,
                }}
              >
                {threadHasNext && !threadLoading && (
                  <Box sx={{ display: 'flex', justifyContent: 'center', mb: 1 }}>
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={loadingMore}
                      onClick={() => loadThread(selectedMemberId, threadPage + 1, true)}
                      sx={{
                        borderColor: tokens.color.border,
                        color: tokens.color.primary,
                        bgcolor: tokens.color.surface,
                        borderRadius: tokens.radius.md,
                      }}
                    >
                      {loadingMore ? (
                        <CircularProgress size={16} sx={{ color: tokens.color.primary }} />
                      ) : (
                        'Load older messages'
                      )}
                    </Button>
                  </Box>
                )}

                {threadError && (
                  <Alert
                    severity="error"
                    sx={{ borderRadius: tokens.radius.md }}
                    action={
                      <Button
                        color="inherit"
                        size="small"
                        onClick={() => loadThread(selectedMemberId, 1, false)}
                      >
                        Retry
                      </Button>
                    }
                  >
                    {threadError}
                  </Alert>
                )}

                {threadLoading ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                    <CircularProgress size={30} sx={{ color: tokens.color.primary }} />
                  </Box>
                ) : messages.length === 0 ? (
                  <Box sx={{ textAlign: 'center', py: 8 }}>
                    <Typography variant="body2" sx={{ color: tokens.color.textMid }}>
                      No messages in this thread yet.
                    </Typography>
                  </Box>
                ) : (
                  messages.map((msg, idx) => {
                    const isAdmin = msg.sender_role === 'admin';
                    const prevDateLabel = idx > 0 ? messages[idx - 1].date_label : null;
                    const showDateHeader = msg.date_label && msg.date_label !== prevDateLabel;

                    return (
                      <React.Fragment key={msg.id}>
                        {showDateHeader && (
                          <Box sx={{ display: 'flex', justifyContent: 'center', my: 0.5 }}>
                            <Chip
                              label={msg.date_label}
                              size="small"
                              sx={{
                                bgcolor: tokens.color.surface,
                                color: tokens.color.textMid,
                                border: `1px solid ${tokens.color.border}`,
                                fontSize: '0.72rem',
                                fontWeight: 600,
                              }}
                            />
                          </Box>
                        )}

                        <Box
                          sx={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: isAdmin ? 'flex-end' : 'flex-start',
                          }}
                        >
                          <Box
                            sx={{
                              maxWidth: { xs: '88%', sm: '74%' },
                              px: 2,
                              py: 1.25,
                              borderRadius: tokens.radius.lg,
                              borderBottomRightRadius: isAdmin ? '4px' : tokens.radius.lg,
                              borderBottomLeftRadius: isAdmin ? tokens.radius.lg : '4px',
                              bgcolor: isAdmin ? tokens.color.primary : tokens.color.surface,
                              color: isAdmin ? '#FFFFFF' : tokens.color.textDark,
                              border: isAdmin ? 'none' : `1px solid ${tokens.color.border}`,
                              boxShadow: tokens.shadow.card,
                            }}
                          >
                            <Typography
                              variant="body2"
                              sx={{
                                color: 'inherit',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                                lineHeight: 1.5,
                              }}
                            >
                              {msg.text}
                            </Typography>
                          </Box>

                          <Typography
                            variant="caption"
                            sx={{
                              color: tokens.color.textMuted,
                              mt: 0.4,
                              px: 0.5,
                              fontSize: '0.7rem',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 0.4,
                            }}
                          >
                            {msg.sender_name} &bull; {formatTime(msg.created_at)}
                            {isAdmin && (
                              <Box
                                component="span"
                                title={msg.is_read ? 'Read by member' : 'Sent'}
                                sx={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  color: msg.is_read
                                    ? tokens.color.primary
                                    : tokens.color.textMuted,
                                }}
                              >
                                {msg.is_read ? (
                                  <DoneAll sx={{ fontSize: 13 }} />
                                ) : (
                                  <Done sx={{ fontSize: 13 }} />
                                )}
                              </Box>
                            )}
                          </Typography>
                        </Box>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={threadEndRef} />
              </Box>

              {/* Reply Composer */}
              <Box
                component="form"
                onSubmit={handleSendReply}
                sx={{
                  p: 2,
                  bgcolor: tokens.color.surface,
                  borderTop: `1px solid ${tokens.color.border}`,
                }}
              >
                {replyError && (
                  <Alert severity="error" sx={{ mb: 1.5, borderRadius: tokens.radius.md }}>
                    {replyError}
                  </Alert>
                )}

                <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-end' }}>
                  <TextField
                    fullWidth
                    multiline
                    minRows={2}
                    maxRows={5}
                    value={replyText}
                    onChange={(e) => {
                      setReplyText(e.target.value);
                      if (replyError) setReplyError(null);
                    }}
                    placeholder="Write a reply to this member..."
                    disabled={sending}
                    inputProps={{ maxLength: MAX_REPLY_LENGTH }}
                    sx={inputSx}
                  />
                  <Button
                    type="submit"
                    variant="contained"
                    disabled={sending || !replyText.trim()}
                    endIcon={
                      sending ? <CircularProgress size={16} color="inherit" /> : <Send fontSize="small" />
                    }
                    sx={{
                      bgcolor: tokens.color.primary,
                      borderRadius: tokens.radius.md,
                      px: 2.5,
                      minHeight: 44,
                      flexShrink: 0,
                      '&:hover': { bgcolor: tokens.color.secondary },
                    }}
                  >
                    Send
                  </Button>
                </Box>

                <Box
                  sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    mt: 0.75,
                  }}
                >
                  <Typography variant="caption" sx={{ color: tokens.color.textMuted }}>
                    Sending a reply also notifies the member in their mobile app.
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      color:
                        replyText.length > MAX_REPLY_LENGTH - 100
                          ? tokens.color.warning
                          : tokens.color.textMuted,
                      fontWeight: 600,
                    }}
                  >
                    {replyText.length}/{MAX_REPLY_LENGTH}
                  </Typography>
                </Box>
              </Box>
            </>
          )}
        </Box>
      </Card>
    </Box>
  );
}
