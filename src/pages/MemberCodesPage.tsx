import React, { useState, useEffect, useCallback } from 'react';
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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Tabs,
  Tab,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  IconButton,
  Tooltip,
  Divider,
} from '@mui/material';
import {
  VpnKey,
  LockReset,
  Search,
  Refresh,
  ContentCopy,
  CheckCircleOutline,
  WarningAmber,
  PersonOutline,
  Close,
} from '@mui/icons-material';
import { formatToastError, notify } from '../utils/toast';
import { tokens, avatarColor } from '../config/theme';
import {
  memberCodesService,
  type OpenResetRequest,
  type DirectoryMember,
} from '../services/memberCodesService';

type CodeType = 'activation' | 'reset';

interface IssuedCodeDialogState {
  type: CodeType;
  memberName: string;
  membershipId: string;
  username?: string;
  code: string;
  expiresAt: string;
}

interface ConfirmIssueState {
  type: CodeType;
  memberId: number;
  memberName: string;
  membershipId: string;
  username?: string;
}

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

const getInitials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || '?';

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

export default function MemberCodesPage() {
  const [tab, setTab] = useState<'requests' | 'directory'>('requests');

  // Open password reset requests state
  const [resetRequests, setResetRequests] = useState<OpenResetRequest[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState<string | null>(null);

  // Member directory state
  const [members, setMembers] = useState<DirectoryMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Confirm & issuing states
  const [confirmIssue, setConfirmIssue] = useState<ConfirmIssueState | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);

  // One-time code display modal
  const [issuedCode, setIssuedCode] = useState<IssuedCodeDialogState | null>(null);
  const [copied, setCopied] = useState(false);

  const loadResetRequests = useCallback(async () => {
    try {
      setRequestsLoading(true);
      setRequestsError(null);
      const data = await memberCodesService.getResetRequests();
      setResetRequests(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load password reset requests';
      setRequestsError(message);
    } finally {
      setRequestsLoading(false);
    }
  }, []);

  const loadMembers = useCallback(async (query?: string) => {
    try {
      setMembersLoading(true);
      setMembersError(null);
      const data = await memberCodesService.searchMembers(query);
      setMembers(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load members';
      setMembersError(message);
    } finally {
      setMembersLoading(false);
    }
  }, []);

  useEffect(() => {
    loadResetRequests();
  }, [loadResetRequests]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    loadMembers(debouncedSearch || undefined);
  }, [debouncedSearch, loadMembers]);

  const handleOpenConfirm = (
    type: CodeType,
    memberId: number,
    memberName: string,
    membershipId: string,
    username?: string
  ) => {
    setIssueError(null);
    setConfirmIssue({ type, memberId, memberName, membershipId, username });
  };

  const handleCloseConfirm = () => {
    if (issuing) return;
    setConfirmIssue(null);
    setIssueError(null);
  };

  const handleConfirmIssue = async () => {
    if (!confirmIssue) return;
    try {
      setIssuing(true);
      setIssueError(null);

      if (confirmIssue.type === 'activation') {
        const res = await memberCodesService.issueActivationCode(confirmIssue.memberId);
        setIssuedCode({
          type: 'activation',
          memberName: confirmIssue.memberName,
          membershipId: res.membership_id,
          username: res.username ?? confirmIssue.username,
          code: res.activation_code,
          expiresAt: res.expires_at,
        });
        notify.success('Activation code issued');
      } else {
        const res = await memberCodesService.issueResetCode(confirmIssue.memberId);
        setIssuedCode({
          type: 'reset',
          memberName: confirmIssue.memberName,
          membershipId: res.membership_id,
          username: res.username ?? confirmIssue.username,
          code: res.reset_code,
          expiresAt: res.expires_at,
        });
        notify.success('Password reset code issued');
        loadResetRequests();
      }

      setCopied(false);
      setConfirmIssue(null);
    } catch (err) {
      const message = formatToastError(err, 'Could not issue code.');
      setIssueError(message);
      notify.error(message);
    } finally {
      setIssuing(false);
    }
  };

  const handleCopyCode = async () => {
    if (!issuedCode) return;
    try {
      await navigator.clipboard.writeText(issuedCode.code);
      setCopied(true);
      notify.success('Code copied');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      notify.warning('Copy failed. Please copy the code manually.');
    }
  };

  const handleCopyUsername = async (username?: string) => {
    if (!username) return;
    try {
      await navigator.clipboard.writeText(username);
      notify.success(`Username copied: ${username}`);
    } catch {
      notify.warning('Copy failed. Please copy the username manually.');
    }
  };

  const handleCopyAllDetails = async () => {
    if (!issuedCode) return;
    const codeLabel = issuedCode.type === 'activation' ? 'Activation Code' : 'Reset Code';
    const lines = [
      `Membership ID: ${issuedCode.membershipId}`,
      ...(issuedCode.username ? [`Username: ${issuedCode.username}`] : []),
      `${codeLabel}: ${issuedCode.code}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      notify.success('Member ID, username & code copied');
    } catch {
      notify.warning('Copy failed. Please copy the details manually.');
    }
  };

  const handleCloseIssuedCode = () => {
    setIssuedCode(null);
    setCopied(false);
  };

  const handleRefreshAll = () => {
    loadResetRequests();
    loadMembers(debouncedSearch || undefined);
  };

  return (
    <Box sx={{ width: '100%', fontFamily: tokens.font.base }}>
      {/* Page Header */}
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
            Member Codes
          </Typography>
          <Typography variant="body2" sx={{ color: tokens.color.textMid, mt: 0.5 }}>
            Issue one-time 6-digit activation codes for new mobile app sign-ups and password reset
            codes for activated members.
          </Typography>
        </Box>

        <Button
          variant="outlined"
          startIcon={<Refresh />}
          onClick={handleRefreshAll}
          disabled={requestsLoading || membersLoading}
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

      {/* Summary Cards */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' },
          gap: 2,
          mb: 3,
        }}
      >
        <Card
          sx={{
            p: 2.5,
            border: `1px solid ${tokens.color.border}`,
            boxShadow: tokens.shadow.card,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
          }}
        >
          <Box
            sx={{
              width: 48,
              height: 48,
              borderRadius: tokens.radius.md,
              bgcolor: resetRequests.length > 0 ? tokens.color.warningPale : tokens.color.primaryPale,
              color: resetRequests.length > 0 ? tokens.color.warning : tokens.color.primary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LockReset />
          </Box>
          <Box>
            <Typography variant="caption" sx={{ color: tokens.color.textMuted, fontWeight: 600 }}>
              OPEN PASSWORD RESET REQUESTS
            </Typography>
            <Typography variant="h5" sx={{ fontWeight: 800, color: tokens.color.textDark }}>
              {requestsLoading ? '—' : resetRequests.length}
            </Typography>
          </Box>
        </Card>

        <Card
          sx={{
            p: 2.5,
            border: `1px solid ${tokens.color.border}`,
            boxShadow: tokens.shadow.card,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
          }}
        >
          <Box
            sx={{
              width: 48,
              height: 48,
              borderRadius: tokens.radius.md,
              bgcolor: tokens.color.primaryPale,
              color: tokens.color.primary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <VpnKey />
          </Box>
          <Box>
            <Typography variant="caption" sx={{ color: tokens.color.textMuted, fontWeight: 600 }}>
              DIRECTORY MEMBERS SHOWN
            </Typography>
            <Typography variant="h5" sx={{ fontWeight: 800, color: tokens.color.textDark }}>
              {membersLoading ? '—' : members.length}
            </Typography>
          </Box>
        </Card>
      </Box>

      {/* Main Card with Tabs */}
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
            value="requests"
            label={
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <span>Open Reset Requests</span>
                <Chip
                  size="small"
                  label={resetRequests.length}
                  sx={{
                    height: 20,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    bgcolor:
                      resetRequests.length > 0
                        ? tokens.color.warningPale
                        : tokens.color.primaryPale,
                    color:
                      resetRequests.length > 0 ? tokens.color.warning : tokens.color.primary,
                  }}
                />
              </Box>
            }
          />
          <Tab value="directory" label="Issue Code to Member" />
        </Tabs>

        {/* Tab 1: Open Password Reset Requests */}
        {tab === 'requests' && (
          <Box sx={{ p: 3 }}>
            {requestsError && (
              <Alert
                severity="error"
                sx={{ mb: 2, borderRadius: tokens.radius.md }}
                action={
                  <Button color="inherit" size="small" onClick={loadResetRequests}>
                    Retry
                  </Button>
                }
              >
                {requestsError}
              </Alert>
            )}

            {requestsLoading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                <CircularProgress size={32} sx={{ color: tokens.color.primary }} />
              </Box>
            ) : resetRequests.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <CheckCircleOutline
                  sx={{ fontSize: 48, color: tokens.color.primaryLight, mb: 1.5 }}
                />
                <Typography variant="h6" sx={{ fontWeight: 700, color: tokens.color.textDark }}>
                  No open password reset requests
                </Typography>
                <Typography variant="body2" sx={{ color: tokens.color.textMid, mt: 0.5 }}>
                  When a member taps Forgot Password in the mobile app, their request will appear
                  here so you can issue a 6-digit reset code.
                </Typography>
              </Box>
            ) : (
              <TableContainer
                component={Paper}
                elevation={0}
                sx={{ border: `1px solid ${tokens.color.border}`, borderRadius: tokens.radius.md }}
              >
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={headCellSx}>Member</TableCell>
                      <TableCell sx={headCellSx}>Membership ID</TableCell>
                      <TableCell sx={headCellSx}>Username</TableCell>
                      <TableCell sx={headCellSx}>Requested At</TableCell>
                      <TableCell sx={{ ...headCellSx, textAlign: 'right' }}>Action</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {resetRequests.map((req, idx) => (
                      <TableRow
                        key={req.id}
                        hover
                        sx={{ '&:last-child td': { borderBottom: 0 } }}
                      >
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Avatar
                              sx={{
                                width: 34,
                                height: 34,
                                bgcolor: avatarColor(idx),
                                fontSize: '0.8rem',
                                fontWeight: 700,
                              }}
                            >
                              {getInitials(req.member_name)}
                            </Avatar>
                            <Typography sx={{ fontWeight: 600, color: tokens.color.textDark }}>
                              {req.member_name}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={req.membership_id}
                            size="small"
                            sx={{
                              fontFamily: 'monospace',
                              fontWeight: 700,
                              bgcolor: tokens.color.primaryPale,
                              color: tokens.color.primary,
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          {req.username ? (
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                              <Typography
                                component="span"
                                sx={{
                                  fontFamily: 'monospace',
                                  fontWeight: 600,
                                  fontSize: '0.88rem',
                                  color: tokens.color.textDark,
                                }}
                              >
                                {req.username}
                              </Typography>
                              <Tooltip title="Copy username">
                                <IconButton
                                  size="small"
                                  aria-label={`Copy username ${req.username}`}
                                  onClick={() => handleCopyUsername(req.username)}
                                  sx={{ color: tokens.color.textMuted, '&:hover': { color: tokens.color.primary } }}
                                >
                                  <ContentCopy sx={{ fontSize: 15 }} />
                                </IconButton>
                              </Tooltip>
                            </Box>
                          ) : (
                            <Typography sx={{ color: tokens.color.textMuted }}>—</Typography>
                          )}
                        </TableCell>
                        <TableCell sx={{ color: tokens.color.textMid }}>
                          {formatDateTime(req.requested_at)}
                        </TableCell>
                        <TableCell align="right">
                          <Button
                            variant="contained"
                            size="small"
                            startIcon={<LockReset />}
                            onClick={() =>
                              handleOpenConfirm(
                                'reset',
                                req.member_id,
                                req.member_name,
                                req.membership_id,
                                req.username
                              )
                            }
                            sx={{
                              bgcolor: tokens.color.primary,
                              borderRadius: tokens.radius.sm,
                              '&:hover': { bgcolor: tokens.color.secondary },
                            }}
                          >
                            Issue Reset Code
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>
        )}

        {/* Tab 2: Member Directory Code Issuance */}
        {tab === 'directory' && (
          <Box sx={{ p: 3 }}>
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 2,
                alignItems: 'center',
                justifyContent: 'space-between',
                mb: 2.5,
              }}
            >
              <TextField
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search member by name, username or membership ID..."
                size="small"
                sx={{ ...inputSx, minWidth: { xs: '100%', sm: 340 } }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search sx={{ color: tokens.color.textMuted, fontSize: 20 }} />
                    </InputAdornment>
                  ),
                }}
              />

              <Typography variant="caption" sx={{ color: tokens.color.textMid }}>
                Activation codes are for un-activated members; reset codes are for activated
                members.
              </Typography>
            </Box>

            {membersError && (
              <Alert
                severity="error"
                sx={{ mb: 2, borderRadius: tokens.radius.md }}
                action={
                  <Button
                    color="inherit"
                    size="small"
                    onClick={() => loadMembers(debouncedSearch || undefined)}
                  >
                    Retry
                  </Button>
                }
              >
                {membersError}
              </Alert>
            )}

            {membersLoading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                <CircularProgress size={32} sx={{ color: tokens.color.primary }} />
              </Box>
            ) : members.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <PersonOutline sx={{ fontSize: 48, color: tokens.color.textMuted, mb: 1.5 }} />
                <Typography variant="h6" sx={{ fontWeight: 700, color: tokens.color.textDark }}>
                  No members found
                </Typography>
                <Typography variant="body2" sx={{ color: tokens.color.textMid, mt: 0.5 }}>
                  {debouncedSearch
                    ? 'Try a different name or membership ID.'
                    : 'Add members first before issuing activation or reset codes.'}
                </Typography>
              </Box>
            ) : (
              <TableContainer
                component={Paper}
                elevation={0}
                sx={{ border: `1px solid ${tokens.color.border}`, borderRadius: tokens.radius.md }}
              >
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={headCellSx}>Member</TableCell>
                      <TableCell sx={headCellSx}>Membership ID</TableCell>
                      <TableCell sx={headCellSx}>Username</TableCell>
                      <TableCell sx={headCellSx}>Collector</TableCell>
                      <TableCell sx={{ ...headCellSx, textAlign: 'right' }}>Issue Code</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {members.map((member, idx) => (
                      <TableRow
                        key={member.id}
                        hover
                        sx={{ '&:last-child td': { borderBottom: 0 } }}
                      >
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Avatar
                              sx={{
                                width: 34,
                                height: 34,
                                bgcolor: avatarColor(idx),
                                fontSize: '0.8rem',
                                fontWeight: 700,
                              }}
                            >
                              {getInitials(member.full_name)}
                            </Avatar>
                            <Typography sx={{ fontWeight: 600, color: tokens.color.textDark }}>
                              {member.full_name}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={member.membership_id}
                            size="small"
                            sx={{
                              fontFamily: 'monospace',
                              fontWeight: 700,
                              bgcolor: tokens.color.primaryPale,
                              color: tokens.color.primary,
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          {member.username ? (
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                              <Typography
                                component="span"
                                sx={{
                                  fontFamily: 'monospace',
                                  fontWeight: 600,
                                  fontSize: '0.88rem',
                                  color: tokens.color.textDark,
                                }}
                              >
                                {member.username}
                              </Typography>
                              <Tooltip title="Copy username">
                                <IconButton
                                  size="small"
                                  aria-label={`Copy username ${member.username}`}
                                  onClick={() => handleCopyUsername(member.username)}
                                  sx={{ color: tokens.color.textMuted, '&:hover': { color: tokens.color.primary } }}
                                >
                                  <ContentCopy sx={{ fontSize: 15 }} />
                                </IconButton>
                              </Tooltip>
                            </Box>
                          ) : (
                            <Typography sx={{ color: tokens.color.textMuted }}>—</Typography>
                          )}
                        </TableCell>
                        <TableCell sx={{ color: tokens.color.textMid }}>
                          {member.collector_name || '—'}
                        </TableCell>
                        <TableCell align="right">
                          <Box sx={{ display: 'inline-flex', gap: 1, flexWrap: 'wrap' }}>
                            <Button
                              variant="outlined"
                              size="small"
                              startIcon={<VpnKey />}
                              onClick={() =>
                                handleOpenConfirm(
                                  'activation',
                                  member.id,
                                  member.full_name,
                                  member.membership_id,
                                  member.username
                                )
                              }
                              sx={{
                                borderColor: tokens.color.primary,
                                color: tokens.color.primary,
                                borderRadius: tokens.radius.sm,
                                '&:hover': {
                                  borderColor: tokens.color.secondary,
                                  bgcolor: tokens.color.primaryPale,
                                },
                              }}
                            >
                              Activation Code
                            </Button>
                            <Button
                              variant="contained"
                              size="small"
                              startIcon={<LockReset />}
                              onClick={() =>
                                handleOpenConfirm(
                                  'reset',
                                  member.id,
                                  member.full_name,
                                  member.membership_id,
                                  member.username
                                )
                              }
                              sx={{
                                bgcolor: tokens.color.primary,
                                borderRadius: tokens.radius.sm,
                                '&:hover': { bgcolor: tokens.color.secondary },
                              }}
                            >
                              Reset Code
                            </Button>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>
        )}
      </Card>

      {/* Confirm Code Issuance Dialog */}
      <Dialog
        open={Boolean(confirmIssue)}
        onClose={handleCloseConfirm}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: tokens.radius.lg } }}
      >
        <DialogTitle sx={{ fontWeight: 700, color: tokens.color.textDark }}>
          {confirmIssue?.type === 'activation'
            ? 'Issue Activation Code?'
            : 'Issue Password Reset Code?'}
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ color: tokens.color.textMid }}>
            {confirmIssue?.type === 'activation'
              ? `Generate a one-time 6-digit activation code for ${confirmIssue.memberName} (${confirmIssue.membershipId}${confirmIssue.username ? `, username: ${confirmIssue.username}` : ''}) so they can activate their mobile app account.`
              : `Generate a one-time 6-digit password reset code for ${confirmIssue?.memberName} (${confirmIssue?.membershipId}${confirmIssue?.username ? `, username: ${confirmIssue.username}` : ''}). Any open reset requests for this member will be closed.`}
          </DialogContentText>
          {issueError && (
            <Alert severity="error" sx={{ mt: 2, borderRadius: tokens.radius.md }}>
              {issueError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={handleCloseConfirm} disabled={issuing} sx={{ color: tokens.color.textMid }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleConfirmIssue}
            disabled={issuing}
            sx={{
              bgcolor: tokens.color.primary,
              borderRadius: tokens.radius.sm,
              '&:hover': { bgcolor: tokens.color.secondary },
            }}
          >
            {issuing ? <CircularProgress size={18} color="inherit" /> : 'Generate Code'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* One-Time Code Display Dialog */}
      <Dialog
        open={Boolean(issuedCode)}
        onClose={handleCloseIssuedCode}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: tokens.radius.lg } }}
      >
        <DialogTitle
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontWeight: 700,
            color: tokens.color.textDark,
          }}
        >
          <span>
            {issuedCode?.type === 'activation'
              ? 'One-Time Activation Code'
              : 'One-Time Password Reset Code'}
          </span>
          <IconButton size="small" onClick={handleCloseIssuedCode} aria-label="Close dialog">
            <Close fontSize="small" />
          </IconButton>
        </DialogTitle>
        <Divider />
        <DialogContent sx={{ pt: 2.5 }}>
          <Alert
            severity="warning"
            icon={<WarningAmber />}
            sx={{ mb: 2.5, borderRadius: tokens.radius.md }}
          >
            Shown once only. Give this code directly to the member — it cannot be viewed again
            after closing this window.
          </Alert>

          <Box sx={{ mb: 2 }}>
            <Typography variant="caption" sx={{ color: tokens.color.textMuted, fontWeight: 700 }}>
              MEMBER
            </Typography>
            <Typography sx={{ fontWeight: 700, color: tokens.color.textDark }}>
              {issuedCode?.memberName} ({issuedCode?.membershipId})
            </Typography>
            {issuedCode?.username && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.75 }}>
                <Typography variant="caption" sx={{ color: tokens.color.textMuted, fontWeight: 700 }}>
                  USERNAME:
                </Typography>
                <Typography
                  component="span"
                  sx={{
                    fontFamily: 'monospace',
                    fontWeight: 700,
                    fontSize: '0.92rem',
                    color: tokens.color.primary,
                    bgcolor: tokens.color.primaryPale,
                    px: 1,
                    py: 0.2,
                    borderRadius: tokens.radius.sm,
                  }}
                >
                  {issuedCode.username}
                </Typography>
                <Tooltip title="Copy username">
                  <IconButton
                    size="small"
                    aria-label="Copy username"
                    onClick={() => handleCopyUsername(issuedCode.username)}
                    sx={{ color: tokens.color.primary }}
                  >
                    <ContentCopy sx={{ fontSize: 15 }} />
                  </IconButton>
                </Tooltip>
              </Box>
            )}
          </Box>

          <Box
            sx={{
              p: 2.5,
              borderRadius: tokens.radius.md,
              bgcolor: tokens.color.surfaceAlt,
              border: `1.5px dashed ${tokens.color.primaryLight}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 2,
              mb: 2,
            }}
          >
            <Typography
              sx={{
                fontFamily: 'monospace',
                fontSize: '2rem',
                fontWeight: 800,
                letterSpacing: '0.28em',
                color: tokens.color.primary,
                userSelect: 'all',
              }}
            >
              {issuedCode?.code}
            </Typography>
            <Tooltip title={copied ? 'Copied' : 'Copy code'}>
              <Button
                variant="outlined"
                size="small"
                startIcon={<ContentCopy fontSize="small" />}
                onClick={handleCopyCode}
                sx={{
                  borderColor: tokens.color.primary,
                  color: tokens.color.primary,
                  borderRadius: tokens.radius.sm,
                  flexShrink: 0,
                }}
              >
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </Tooltip>
          </Box>

          <Typography variant="body2" sx={{ color: tokens.color.textMid }}>
            <strong>Expires:</strong> {issuedCode ? formatDateTime(issuedCode.expiresAt) : '—'}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button
            variant="outlined"
            startIcon={<ContentCopy fontSize="small" />}
            onClick={handleCopyAllDetails}
            sx={{
              borderColor: tokens.color.primary,
              color: tokens.color.primary,
              borderRadius: tokens.radius.md,
              whiteSpace: 'nowrap',
              '&:hover': { borderColor: tokens.color.secondary, bgcolor: tokens.color.primaryPale },
            }}
          >
            Copy All
          </Button>
          <Button
            variant="contained"
            onClick={handleCloseIssuedCode}
            fullWidth
            sx={{
              bgcolor: tokens.color.primary,
              borderRadius: tokens.radius.md,
              '&:hover': { bgcolor: tokens.color.secondary },
            }}
          >
            Done
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
