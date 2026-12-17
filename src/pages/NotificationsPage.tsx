import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Card,
  Typography,
  TextField,
  Button,
  Chip,
  Alert,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Tabs,
  Tab,
  Radio,
  RadioGroup,
  FormControlLabel,
  FormControl,
  FormLabel,
  Autocomplete,
  Checkbox,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Divider,
} from '@mui/material';
import {
  Campaign,
  Send,
  History,
  Refresh,
  WarningAmber,
  ChevronLeft,
  ChevronRight,
  CheckBoxOutlineBlank,
  CheckBox,
  NotificationsNone,
  People,
} from '@mui/icons-material';
import { formatToastError, notify } from '../utils/toast';
import { tokens } from '../config/theme';
import {
  notificationsService,
  type NotificationRecipientOption,
  type AdminSentBatch,
} from '../services/notificationsService';
import { useRealtime } from '../hooks/useRealtime';

const TITLE_MAX_LENGTH = 120;
const BODY_MAX_LENGTH = 500;
const MAX_SELECTED_MEMBERS = 1000;
const SENT_PAGE_SIZE = 15;

type TargetMode = 'selected' | 'all';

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

const headCellSx = {
  fontWeight: 700,
  fontSize: '0.72rem',
  color: tokens.color.textMuted,
  textTransform: 'uppercase' as const,
  letterSpacing: 0.6,
  borderBottom: `2px solid ${tokens.color.border}`,
  bgcolor: tokens.color.surfaceAlt,
};

const formatDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export default function NotificationsPage() {
  const [tab, setTab] = useState<'send' | 'history'>('send');

  // Active members for recipient selection and broadcast recipient count
  const [activeMembers, setActiveMembers] = useState<NotificationRecipientOption[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState<string | null>(null);

  // Compose form state — default target is ALWAYS 'selected', never 'all'
  const [targetMode, setTargetMode] = useState<TargetMode>('selected');
  const [selectedMembers, setSelectedMembers] = useState<NotificationRecipientOption[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [formErrors, setFormErrors] = useState<{
    title?: string;
    body?: string;
    recipients?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // Confirm broadcast-to-all dialog
  const [confirmAllOpen, setConfirmAllOpen] = useState(false);

  // Sent history state
  const [sentBatches, setSentBatches] = useState<AdminSentBatch[]>([]);
  const [sentCount, setSentCount] = useState(0);
  const [sentPage, setSentPage] = useState(1);
  const [sentHasNext, setSentHasNext] = useState(false);
  const [sentHasPrev, setSentHasPrev] = useState(false);
  const [sentLoading, setSentLoading] = useState(true);
  const [sentError, setSentError] = useState<string | null>(null);

  // Detail modal for reading full batch content
  const [selectedBatch, setSelectedBatch] = useState<AdminSentBatch | null>(null);

  const loadActiveMembers = useCallback(async () => {
    try {
      setMembersLoading(true);
      setMembersError(null);
      const data = await notificationsService.listActiveMembers();
      setActiveMembers(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load active members';
      setMembersError(message);
    } finally {
      setMembersLoading(false);
    }
  }, []);

  const loadSentHistory = useCallback(async (page: number = 1) => {
    try {
      setSentLoading(true);
      setSentError(null);
      const data = await notificationsService.listSentBatches(page, SENT_PAGE_SIZE);
      setSentBatches(Array.isArray(data.results) ? data.results : []);
      setSentCount(data.count ?? 0);
      setSentPage(data.page ?? page);
      setSentHasNext(Boolean(data.next));
      setSentHasPrev(Boolean(data.previous));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load sent history';
      setSentError(message);
    } finally {
      setSentLoading(false);
    }
  }, []);

  useEffect(() => {
    loadActiveMembers();
    loadSentHistory(1);
  }, [loadActiveMembers, loadSentHistory]);

  useRealtime((event) => {
    if (event.type === 'admin_notification_sent' && sentPage === 1) {
      loadSentHistory(1);
    }
  });

  const validateForm = (): boolean => {
    const errors: { title?: string; body?: string; recipients?: string } = {};
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();

    if (!trimmedTitle) {
      errors.title = 'Notification title is required.';
    } else if (trimmedTitle.length > TITLE_MAX_LENGTH) {
      errors.title = `Title must be ${TITLE_MAX_LENGTH} characters or fewer.`;
    }

    if (!trimmedBody) {
      errors.body = 'Notification message is required.';
    } else if (trimmedBody.length > BODY_MAX_LENGTH) {
      errors.body = `Message must be ${BODY_MAX_LENGTH} characters or fewer.`;
    }

    if (targetMode === 'selected') {
      if (selectedMembers.length === 0) {
        errors.recipients = 'Select at least one member to notify.';
      } else if (selectedMembers.length > MAX_SELECTED_MEMBERS) {
        errors.recipients = `You can select at most ${MAX_SELECTED_MEMBERS} members per batch.`;
      }
    } else if (membersLoading) {
      errors.recipients = 'Please wait for the active member count to finish loading.';
    } else if (membersError) {
      errors.recipients = 'Could not verify the active member count. Retry loading members first.';
    } else if (activeMembers.length === 0) {
      errors.recipients = 'No active members are available to receive this notification.';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const dispatchSend = async (confirmAll: boolean) => {
    try {
      setSending(true);
      setSubmitError(null);

      const payload =
        targetMode === 'all'
          ? {
              title: title.trim(),
              body: body.trim(),
              all: true,
              confirm: confirmAll,
            }
          : {
              title: title.trim(),
              body: body.trim(),
              member_ids: selectedMembers.map((m) => m.id),
              all: false,
            };

      const res = await notificationsService.sendNotification(payload);
      notify.success(
        `Sent to ${res.recipient_count} member${res.recipient_count === 1 ? '' : 's'}`
      );

      // Reset form back to safe default ('selected')
      setTitle('');
      setBody('');
      setSelectedMembers([]);
      setTargetMode('selected');
      setFormErrors({});
      setConfirmAllOpen(false);

      // Refresh Sent History audit log
      loadSentHistory(1);
    } catch (err) {
      const message = formatToastError(err, 'Could not send notification.');
      setSubmitError(message);
      notify.error(message);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!validateForm()) return;

    if (targetMode === 'all') {
      // Never send to everyone without explicit confirmation showing recipient count
      setConfirmAllOpen(true);
      return;
    }

    dispatchSend(false);
  };

  const handleConfirmSendAll = () => {
    dispatchSend(true);
  };

  const handleRefreshAll = () => {
    loadActiveMembers();
    loadSentHistory(sentPage);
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
          <Typography
            variant="h5"
            sx={{ fontWeight: 800, color: tokens.color.textDark, letterSpacing: '-0.02em' }}
          >
            Notifications
          </Typography>
          <Typography variant="body2" sx={{ color: tokens.color.textMid, mt: 0.5 }}>
            Send in-app alert notifications to selected or all active mobile app members and review
            the sent audit history.
          </Typography>
        </Box>

        <Button
          variant="outlined"
          startIcon={<Refresh />}
          onClick={handleRefreshAll}
          disabled={membersLoading || sentLoading}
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

      {/* Main Tabbed Card */}
      <Card
        sx={{
          border: `1px solid ${tokens.color.border}`,
          boxShadow: tokens.shadow.card,
          overflow: 'hidden',
        }}
      >
        <Tabs
          value={tab}
          onChange={(_, val) => setTab(val)}
          sx={{
            px: 2,
            borderBottom: `1px solid ${tokens.color.border}`,
            bgcolor: tokens.color.surfaceAlt,
            '& .MuiTab-root': {
              textTransform: 'none',
              fontWeight: 600,
              color: tokens.color.textMid,
              minHeight: 52,
            },
            '& .Mui-selected': {
              color: `${tokens.color.primary} !important`,
            },
            '& .MuiTabs-indicator': {
              backgroundColor: tokens.color.primary,
              height: 3,
            },
          }}
        >
          <Tab
            value="send"
            icon={<Campaign fontSize="small" />}
            iconPosition="start"
            label="Send Notification"
          />
          <Tab
            value="history"
            icon={<History fontSize="small" />}
            iconPosition="start"
            label={
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <span>Sent History</span>
                <Chip
                  size="small"
                  label={sentCount}
                  sx={{
                    height: 20,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    bgcolor: tokens.color.primaryPale,
                    color: tokens.color.primary,
                  }}
                />
              </Box>
            }
          />
        </Tabs>

        {/* Tab 1: Compose & Send */}
        {tab === 'send' && (
          <Box component="form" onSubmit={handleSubmit} sx={{ p: { xs: 2.5, sm: 3.5 }, maxWidth: 760 }}>
            {submitError && (
              <Alert severity="error" sx={{ mb: 2.5, borderRadius: tokens.radius.md }}>
                {submitError}
              </Alert>
            )}

            {membersError && (
              <Alert
                severity="warning"
                sx={{ mb: 2.5, borderRadius: tokens.radius.md }}
                action={
                  <Button color="inherit" size="small" onClick={loadActiveMembers}>
                    Retry
                  </Button>
                }
              >
                {membersError}
              </Alert>
            )}

            {/* Recipients Target Mode */}
            <FormControl component="fieldset" sx={{ mb: 2.5, width: '100%' }}>
              <FormLabel
                component="legend"
                sx={{
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  color: tokens.color.textDark,
                  '&.Mui-focused': { color: tokens.color.textDark },
                  mb: 0.75,
                }}
              >
                Recipients
              </FormLabel>
              <RadioGroup
                row
                value={targetMode}
                onChange={(e) => {
                  setTargetMode(e.target.value as TargetMode);
                  setFormErrors((prev) => ({ ...prev, recipients: undefined }));
                }}
              >
                <FormControlLabel
                  value="selected"
                  control={
                    <Radio
                      sx={{
                        color: tokens.color.primary,
                        '&.Mui-checked': { color: tokens.color.primary },
                      }}
                    />
                  }
                  label="Selected members"
                />
                <FormControlLabel
                  value="all"
                  control={
                    <Radio
                      sx={{
                        color: tokens.color.primary,
                        '&.Mui-checked': { color: tokens.color.primary },
                      }}
                    />
                  }
                  label={
                    membersLoading
                      ? 'All active members (loading count...)'
                      : `All active members (${activeMembers.length})`
                  }
                />
              </RadioGroup>
            </FormControl>

            {/* Selected Members Picker */}
            {targetMode === 'selected' ? (
              <Box sx={{ mb: 3 }}>
                <Autocomplete
                  multiple
                  disableCloseOnSelect
                  options={activeMembers}
                  loading={membersLoading}
                  value={selectedMembers}
                  onChange={(_, newValue) => {
                    setSelectedMembers(newValue);
                    if (formErrors.recipients) {
                      setFormErrors((prev) => ({ ...prev, recipients: undefined }));
                    }
                  }}
                  isOptionEqualToValue={(opt, val) => opt.id === val.id}
                  getOptionLabel={(opt) => `${opt.full_name} (${opt.membership_id})`}
                  renderOption={(props, option, { selected }) => {
                    const { key, ...rest } = props;
                    return (
                      <li key={key} {...rest}>
                        <Checkbox
                          icon={<CheckBoxOutlineBlank fontSize="small" />}
                          checkedIcon={<CheckBox fontSize="small" />}
                          checked={selected}
                          sx={{
                            mr: 1,
                            color: tokens.color.primary,
                            '&.Mui-checked': { color: tokens.color.primary },
                          }}
                        />
                        <Box>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {option.full_name}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{ fontFamily: 'monospace', color: tokens.color.textMid }}
                          >
                            {option.membership_id}
                          </Typography>
                        </Box>
                      </li>
                    );
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Choose members"
                      placeholder="Search by name or membership ID..."
                      error={Boolean(formErrors.recipients)}
                      helperText={
                        formErrors.recipients ||
                        `${selectedMembers.length} member${selectedMembers.length === 1 ? '' : 's'} selected (max ${MAX_SELECTED_MEMBERS})`
                      }
                      sx={inputSx}
                    />
                  )}
                />

                {selectedMembers.length > 0 && (
                  <Box sx={{ mt: 1, display: 'flex', justifyContent: 'flex-end' }}>
                    <Button
                      size="small"
                      onClick={() => setSelectedMembers([])}
                      sx={{ color: tokens.color.textMid }}
                    >
                      Clear selection
                    </Button>
                  </Box>
                )}
              </Box>
            ) : (
              <Alert
                severity="warning"
                icon={<WarningAmber />}
                sx={{ mb: 3, borderRadius: tokens.radius.md }}
              >
                {membersLoading
                  ? 'Loading active member count...'
                  : `You are targeting all ${activeMembers.length} active member${activeMembers.length === 1 ? '' : 's'}. You will be asked to confirm the exact recipient count before sending.`}
              </Alert>
            )}

            {targetMode === 'all' && formErrors.recipients && (
              <Alert severity="error" sx={{ mb: 2.5, borderRadius: tokens.radius.md }}>
                {formErrors.recipients}
              </Alert>
            )}

            {/* Title Field */}
            <Box sx={{ mb: 2.5 }}>
              <TextField
                fullWidth
                label="Alert Title"
                placeholder="e.g. Monthly SACCO Meeting Reminder"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (formErrors.title) setFormErrors((prev) => ({ ...prev, title: undefined }));
                }}
                disabled={sending}
                error={Boolean(formErrors.title)}
                helperText={
                  formErrors.title || `${title.length}/${TITLE_MAX_LENGTH} characters`
                }
                inputProps={{ maxLength: TITLE_MAX_LENGTH }}
                sx={inputSx}
              />
            </Box>

            {/* Body Field */}
            <Box sx={{ mb: 3 }}>
              <TextField
                fullWidth
                multiline
                minRows={4}
                maxRows={8}
                label="Alert Message"
                placeholder="Write the message members will see in their Notifications screen..."
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  if (formErrors.body) setFormErrors((prev) => ({ ...prev, body: undefined }));
                }}
                disabled={sending}
                error={Boolean(formErrors.body)}
                helperText={
                  formErrors.body || `${body.length}/${BODY_MAX_LENGTH} characters`
                }
                inputProps={{ maxLength: BODY_MAX_LENGTH }}
                sx={inputSx}
              />
            </Box>

            {/* Submit Actions */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={sending}
                startIcon={
                  sending ? (
                    <CircularProgress size={18} color="inherit" />
                  ) : (
                    <Send fontSize="small" />
                  )
                }
                sx={{
                  bgcolor: tokens.color.primary,
                  borderRadius: tokens.radius.md,
                  px: 3,
                  '&:hover': { bgcolor: tokens.color.secondary },
                }}
              >
                {targetMode === 'all'
                  ? 'Review & Send to All'
                  : `Send Notification${selectedMembers.length > 0 ? ` (${selectedMembers.length})` : ''}`}
              </Button>

              <Typography variant="caption" sx={{ color: tokens.color.textMuted }}>
                Delivered as an in-app <strong>alert</strong> notification in the member mobile app.
              </Typography>
            </Box>
          </Box>
        )}

        {/* Tab 2: Sent History (Audit Log) */}
        {tab === 'history' && (
          <Box sx={{ p: 3 }}>
            {sentError && (
              <Alert
                severity="error"
                sx={{ mb: 2, borderRadius: tokens.radius.md }}
                action={
                  <Button color="inherit" size="small" onClick={() => loadSentHistory(sentPage)}>
                    Retry
                  </Button>
                }
              >
                {sentError}
              </Alert>
            )}

            {sentLoading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                <CircularProgress size={32} sx={{ color: tokens.color.primary }} />
              </Box>
            ) : sentBatches.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <NotificationsNone sx={{ fontSize: 48, color: tokens.color.textMuted, mb: 1.5 }} />
                <Typography variant="h6" sx={{ fontWeight: 700, color: tokens.color.textDark }}>
                  No notifications sent yet
                </Typography>
                <Typography variant="body2" sx={{ color: tokens.color.textMid, mt: 0.5 }}>
                  Admin-sent alert batches will be logged here with sender details and recipient
                  counts.
                </Typography>
              </Box>
            ) : (
              <>
                <TableContainer
                  component={Paper}
                  elevation={0}
                  sx={{ border: `1px solid ${tokens.color.border}`, borderRadius: tokens.radius.md }}
                >
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={headCellSx}>Notification</TableCell>
                        <TableCell sx={headCellSx}>Category</TableCell>
                        <TableCell sx={headCellSx}>Recipients</TableCell>
                        <TableCell sx={headCellSx}>Sent By</TableCell>
                        <TableCell sx={headCellSx}>Sent At</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {sentBatches.map((batch) => (
                        <TableRow
                          key={batch.batch_id}
                          hover
                          onClick={() => setSelectedBatch(batch)}
                          sx={{
                            cursor: 'pointer',
                            '&:last-child td': { borderBottom: 0 },
                          }}
                        >
                          <TableCell sx={{ maxWidth: 340 }}>
                            <Typography
                              noWrap
                              sx={{ fontWeight: 700, color: tokens.color.textDark, fontSize: '0.9rem' }}
                            >
                              {batch.title}
                            </Typography>
                            <Typography
                              noWrap
                              variant="body2"
                              sx={{ color: tokens.color.textMid, fontSize: '0.82rem' }}
                            >
                              {batch.body}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={batch.category}
                              size="small"
                              sx={{
                                textTransform: 'capitalize',
                                fontWeight: 700,
                                bgcolor: tokens.color.primaryPale,
                                color: tokens.color.primary,
                              }}
                            />
                          </TableCell>
                          <TableCell>
                            <Chip
                              icon={<People sx={{ fontSize: 16 }} />}
                              label={batch.recipient_count}
                              size="small"
                              variant="outlined"
                              sx={{
                                borderColor: tokens.color.border,
                                fontWeight: 700,
                                color: tokens.color.textDark,
                              }}
                            />
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" sx={{ fontWeight: 600, color: tokens.color.textDark }}>
                              {batch.sent_by?.name || 'Admin'}
                            </Typography>
                            {batch.sent_by?.email && (
                              <Typography variant="caption" sx={{ color: tokens.color.textMuted }}>
                                {batch.sent_by.email}
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell sx={{ color: tokens.color.textMid, whiteSpace: 'nowrap' }}>
                            {formatDateTime(batch.created_at)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>

                {(sentHasPrev || sentHasNext) && (
                  <Box
                    sx={{
                      mt: 2,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Typography variant="caption" sx={{ color: tokens.color.textMid }}>
                      Showing page {sentPage} ({sentCount} total batch{sentCount === 1 ? '' : 'es'})
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1 }}>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<ChevronLeft />}
                        disabled={!sentHasPrev || sentLoading}
                        onClick={() => loadSentHistory(sentPage - 1)}
                        sx={{ borderColor: tokens.color.border, color: tokens.color.primary }}
                      >
                        Previous
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        endIcon={<ChevronRight />}
                        disabled={!sentHasNext || sentLoading}
                        onClick={() => loadSentHistory(sentPage + 1)}
                        sx={{ borderColor: tokens.color.border, color: tokens.color.primary }}
                      >
                        Next
                      </Button>
                    </Box>
                  </Box>
                )}
              </>
            )}
          </Box>
        )}
      </Card>

      {/* Send-to-All Confirmation Dialog */}
      <Dialog
        open={confirmAllOpen}
        onClose={() => {
          if (!sending) setConfirmAllOpen(false);
        }}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: tokens.radius.lg } }}
      >
        <DialogTitle sx={{ fontWeight: 700, color: tokens.color.textDark, display: 'flex', alignItems: 'center', gap: 1 }}>
          <WarningAmber sx={{ color: tokens.color.warning }} />
          <span>Confirm Broadcast to All Active Members</span>
        </DialogTitle>
        <Divider />
        <DialogContent sx={{ pt: 2.5 }}>
          <Alert severity="warning" sx={{ mb: 2.5, borderRadius: tokens.radius.md }}>
            You are about to send this notification to{' '}
            <strong>
              {activeMembers.length} active member{activeMembers.length === 1 ? '' : 's'}
            </strong>
            . This action cannot be undone.
          </Alert>

          <Box
            sx={{
              p: 2,
              borderRadius: tokens.radius.md,
              bgcolor: tokens.color.surfaceAlt,
              border: `1px solid ${tokens.color.border}`,
            }}
          >
            <Typography variant="caption" sx={{ color: tokens.color.textMuted, fontWeight: 700 }}>
              PREVIEW
            </Typography>
            <Typography sx={{ fontWeight: 700, color: tokens.color.textDark, mt: 0.5 }}>
              {title.trim()}
            </Typography>
            <Typography
              variant="body2"
              sx={{ color: tokens.color.textMid, mt: 0.75, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
            >
              {body.trim()}
            </Typography>
          </Box>

          {submitError && (
            <Alert severity="error" sx={{ mt: 2, borderRadius: tokens.radius.md }}>
              {submitError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button
            onClick={() => setConfirmAllOpen(false)}
            disabled={sending}
            sx={{ color: tokens.color.textMid }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleConfirmSendAll}
            disabled={sending}
            startIcon={
              sending ? <CircularProgress size={16} color="inherit" /> : <Send fontSize="small" />
            }
            sx={{
              bgcolor: tokens.color.primary,
              borderRadius: tokens.radius.sm,
              '&:hover': { bgcolor: tokens.color.secondary },
            }}
          >
            Confirm &amp; Send to {activeMembers.length} Member{activeMembers.length === 1 ? '' : 's'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Sent Batch Detail Dialog */}
      <Dialog
        open={Boolean(selectedBatch)}
        onClose={() => setSelectedBatch(null)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: tokens.radius.lg } }}
      >
        <DialogTitle sx={{ fontWeight: 700, color: tokens.color.textDark }}>
          {selectedBatch?.title}
        </DialogTitle>
        <Divider />
        <DialogContent sx={{ pt: 2.5 }}>
          <DialogContentText
            sx={{
              color: tokens.color.textDark,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              mb: 2.5,
            }}
          >
            {selectedBatch?.body}
          </DialogContentText>

          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, color: tokens.color.textMid }}>
            <Chip
              size="small"
              label={`Category: ${selectedBatch?.category ?? ''}`}
              sx={{ bgcolor: tokens.color.primaryPale, color: tokens.color.primary, fontWeight: 600 }}
            />
            <Chip
              size="small"
              label={`Recipients: ${selectedBatch?.recipient_count ?? 0}`}
              variant="outlined"
            />
          </Box>

          <Typography variant="body2" sx={{ color: tokens.color.textMid, mt: 2 }}>
            <strong>Sent by:</strong> {selectedBatch?.sent_by?.name || 'Admin'}
            {selectedBatch?.sent_by?.email ? ` (${selectedBatch.sent_by.email})` : ''}
          </Typography>
          <Typography variant="body2" sx={{ color: tokens.color.textMid, mt: 0.5 }}>
            <strong>Sent at:</strong> {selectedBatch ? formatDateTime(selectedBatch.created_at) : '—'}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setSelectedBatch(null)} sx={{ color: tokens.color.primary }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
