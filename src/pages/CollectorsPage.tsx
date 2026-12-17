import React, { useState, useEffect, useRef } from 'react';
import {
  Box,
  Typography,
  Card,
  Paper,
  TextField,
  Button,
  Chip,
  Avatar,
  IconButton,
  Alert,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  InputAdornment,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Tabs,
  Tab,
  Tooltip,
  Checkbox,
  Switch,
  FormControlLabel,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
} from '@mui/material';
import {
  Add, Search, PersonPin, SwapHoriz,
  Edit, Save, Close, GroupsOutlined, DeleteOutline,
} from '@mui/icons-material';
import { AdminNotificationBell } from '../components/AdminNotificationBell';

import { tokens, avatarColor } from '../config/theme';
import { collectorsService } from '../services/collectorsService';
import type { Collector, CollectorMember, ReassignResult } from '../services/collectorsService';

const inputSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: tokens.radius.md,
    bgcolor: tokens.color.surface,
    '& fieldset': { borderColor: tokens.color.border },
    '&:hover fieldset': { borderColor: tokens.color.primaryLight },
    '&.Mui-focused fieldset': { borderColor: tokens.color.primary, borderWidth: 2 },
  },
};

const headCellSx = {
  fontWeight: 700,
  fontSize: '0.72rem',
  color: tokens.color.textMuted,
  textTransform: 'uppercase' as const,
  borderBottom: `2px solid ${tokens.color.border}`,
};

const getInitials = (name: string) =>
  name.split(' ').slice(0, 2).map((n) => n.charAt(0).toUpperCase()).join('');

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>; // throw to show the error inside the dialog
}

export default function CollectorsPage() {
  const [tab, setTab] = useState<'collectors' | 'reassign'>('collectors');

  // ── Collectors list + create form ───────────────────────────────────────
  const [collectors, setCollectors] = useState<Collector[]>([]);
  const [collectorsLoading, setCollectorsLoading] = useState(true);
  const [collectorsError, setCollectorsError] = useState<string | null>(null);
  const [listSuccess, setListSuccess] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);

  // ── Inline edit collector ───────────────────────────────────────────────
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // ── Confirm dialog (delete collector / move all) ────────────────────────
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // ── Reassign tab ────────────────────────────────────────────────────────
  const [selectedCollectorId, setSelectedCollectorId] = useState<number | ''>('');
  const [members, setMembers] = useState<CollectorMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [pending, setPending] = useState<{ [memberId: number]: number }>({}); // one-by-one edits
  const [bulkTarget, setBulkTarget] = useState<number | ''>('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [emptyNotice, setEmptyNotice] = useState<Collector | null>(null);
  const requestCounter = useRef(0);

  const selectedCollector = collectors.find((c) => c.id === selectedCollectorId) || null;
  const targetOptions = collectors.filter((c) => c.is_active !== false && c.id !== selectedCollectorId);
  const pendingCount = Object.keys(pending).length;

  // ── Loading ─────────────────────────────────────────────────────────────
  useEffect(() => { loadCollectors(); }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(memberSearch.trim()), 400);
    return () => clearTimeout(t);
  }, [memberSearch]);

  useEffect(() => {
    if (tab !== 'reassign' || selectedCollectorId === '') return;
    loadCollectorMembers(selectedCollectorId, debouncedSearch);
  }, [tab, selectedCollectorId, debouncedSearch]);

  const loadCollectors = async (quiet = false) => {
    try {
      if (!quiet) setCollectorsLoading(true);
      setCollectorsError(null);
      const data = await collectorsService.getCollectors(false); // active + inactive
      setCollectors(data);
    } catch (err: any) {
      setCollectorsError(err.message || 'Failed to load collectors');
    } finally {
      if (!quiet) setCollectorsLoading(false);
    }
  };

  const loadCollectorMembers = async (collectorId: number, search: string) => {
    const myRequest = ++requestCounter.current;
    try {
      setMembersLoading(true);
      setMembersError(null);
      const data = await collectorsService.getCollectorMembers(collectorId, search || undefined);
      if (myRequest !== requestCounter.current) return; // a newer request replaced this one
      setMembers(data.results);
    } catch (err: any) {
      if (myRequest !== requestCounter.current) return;
      setMembersError(err.message || 'Failed to load members');
      setMembers([]);
    } finally {
      if (myRequest === requestCounter.current) setMembersLoading(false);
    }
  };

  // ── Create / edit collector ─────────────────────────────────────────────
  const handleCreateCollector = async () => {
    if (!newName.trim()) {
      setCreateError('Name is required.');
      return;
    }
    try {
      setCreateLoading(true);
      setCreateError(null);
      const collector = await collectorsService.createCollector({
        name: newName.trim(),
        phone_number: newPhone.trim() || undefined,
      });
      setCollectors((prev) => [...prev, { ...collector, members_count: collector.members_count ?? 0 }]);
      setNewName('');
      setNewPhone('');
      setCreateSuccess(`Collector "${collector.name}" added.`);
      setTimeout(() => setCreateSuccess(null), 4000);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create collector');
    } finally {
      setCreateLoading(false);
    }
  };

  const startEdit = (collector: Collector) => {
    setEditingId(collector.id);
    setEditName(collector.name);
    setEditPhone(collector.phone_number || '');
    setEditActive(collector.is_active !== false);
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditError(null);
  };

  const saveEdit = async (collectorId: number) => {
    if (!editName.trim()) {
      setEditError('Name is required.');
      return;
    }
    try {
      setEditLoading(true);
      setEditError(null);
      const updated = await collectorsService.updateCollector(collectorId, {
        name: editName.trim(),
        phone_number: editPhone.trim() || undefined,
        is_active: editActive,
      });
      setCollectors((prev) => prev.map((c) => (c.id === collectorId ? { ...c, ...updated } : c)));
      setEditingId(null);
    } catch (err: any) {
      setEditError(err.message || 'Failed to update collector');
    } finally {
      setEditLoading(false);
    }
  };

  // ── Confirm dialog helpers ──────────────────────────────────────────────
  const openConfirm = (state: ConfirmState) => {
    setConfirmError(null);
    setConfirm(state);
  };

  const closeConfirm = () => {
    if (confirmBusy) return;
    setConfirm(null);
    setConfirmError(null);
  };

  const runConfirm = async () => {
    if (!confirm) return;
    try {
      setConfirmBusy(true);
      setConfirmError(null);
      await confirm.onConfirm();
      setConfirm(null);
    } catch (err: any) {
      setConfirmError(err.message || 'Action failed');
    } finally {
      setConfirmBusy(false);
    }
  };

  // ── Delete collector ────────────────────────────────────────────────────
  const askDelete = (collector: Collector) => {
    openConfirm({
      title: `Delete "${collector.name}"?`,
      message: 'This collector has no members, so it can be deleted. This cannot be undone.',
      confirmLabel: 'Delete',
      onConfirm: async () => {
        await collectorsService.deleteCollector(collector.id); // server refuses if members exist
        setCollectors((prev) => prev.filter((c) => c.id !== collector.id));
        if (selectedCollectorId === collector.id) {
          setSelectedCollectorId('');
          setMembers([]);
        }
        setEmptyNotice(null);
        setListSuccess(`Collector "${collector.name}" deleted.`);
        setTimeout(() => setListSuccess(null), 5000);
      },
    });
  };

  // ── Reassign tab handlers ───────────────────────────────────────────────
  const goManageMembers = (collectorId: number) => {
    handleSelectCollector(collectorId);
    setTab('reassign');
  };

  const handleSelectCollector = (collectorId: number | '') => {
    setSelectedCollectorId(collectorId);
    setMembers([]);
    setChecked(new Set());
    setPending({});
    setMemberSearch('');
    setDebouncedSearch('');
    setBulkTarget('');
    setActionError(null);
    setActionSuccess(null);
    setEmptyNotice(null);
  };

  const toggleChecked = (memberId: number) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  };

  const allVisibleChecked = members.length > 0 && members.every((m) => checked.has(m.id));
  const someVisibleChecked = members.some((m) => checked.has(m.id)) && !allVisibleChecked;

  const toggleAllVisible = () => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (allVisibleChecked) members.forEach((m) => next.delete(m.id));
      else members.forEach((m) => next.add(m.id));
      return next;
    });
  };

  const handlePendingChange = (memberId: number, value: number | '') => {
    setPending((prev) => {
      const next = { ...prev };
      if (value === '') delete next[memberId];
      else next[memberId] = value;
      return next;
    });
  };

  // After any successful move: refresh counts + members, show the result.
  const afterMove = async (source: Collector, result: ReassignResult, message: string) => {
    setActionSuccess(message);
    setTimeout(() => setActionSuccess(null), 6000);
    setChecked(new Set());
    setPending({});
    await Promise.all([loadCollectors(true), loadCollectorMembers(source.id, debouncedSearch)]);
    setEmptyNotice(result.remaining_members === 0 ? source : null);
  };

  // Run a move; on failure show the server message and refresh (the list may be stale).
  const runMove = async (source: Collector, move: () => Promise<ReassignResult>, message: (r: ReassignResult) => string) => {
    try {
      setActionLoading(true);
      setActionError(null);
      const result = await move();
      await afterMove(source, result, message(result));
    } catch (err: any) {
      setActionError(err.message || 'Failed to move members');
      setChecked(new Set());
      setPending({});
      await Promise.all([loadCollectors(true), loadCollectorMembers(source.id, debouncedSearch)]);
    } finally {
      setActionLoading(false);
    }
  };

  const targetName = (id: number | '') => collectors.find((c) => c.id === id)?.name || 'the selected collector';
  const plural = (n: number) => `${n} member${n !== 1 ? 's' : ''}`;

  const handleMoveSelected = () => {
    if (!selectedCollector || bulkTarget === '' || checked.size === 0) return;
    const to = bulkTarget;
    runMove(
      selectedCollector,
      () => collectorsService.moveSelectedMembers(selectedCollector.id, to, Array.from(checked)),
      (r) => `Moved ${plural(r.moved)} from ${selectedCollector.name} to ${targetName(to)}.`
    );
  };

  const handleMoveAll = () => {
    if (!selectedCollector || bulkTarget === '') return;
    const source = selectedCollector;
    const to = bulkTarget;
    const total = source.members_count ?? members.length;
    openConfirm({
      title: `Move all members of "${source.name}"?`,
      message: `All ${plural(total)} (including inactive ones, and any hidden by the search) will move to ${targetName(to)}.`,
      confirmLabel: 'Move all',
      onConfirm: async () => {
        const result = await collectorsService.moveAllMembers(source.id, to);
        await afterMove(source, result, `Moved ${plural(result.moved)} from ${source.name} to ${targetName(to)}.`);
      },
    });
  };

  const handleSavePending = () => {
    if (!selectedCollector || pendingCount === 0) return;
    const moves = Object.entries(pending).map(([memberId, collectorId]) => ({
      member_id: Number(memberId),
      collector_id: collectorId,
    }));
    runMove(
      selectedCollector,
      () => collectorsService.moveEachMember(selectedCollector.id, moves),
      (r) => `Saved. Moved ${plural(r.moved)} out of ${selectedCollector.name}.`
    );
  };

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: tokens.color.bg, fontFamily: tokens.font.base }}>
      {/* Top bar */}
      <Box sx={{
        background: tokens.color.surface, borderBottom: `1px solid ${tokens.color.border}`,
        px: { xs: 2, md: 4 }, py: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        position: 'sticky', top: 0, zIndex: 100, boxShadow: '0 1px 4px rgba(45,106,79,0.06)',
      }}>
        <Typography sx={{ fontWeight: 700, fontSize: '1.15rem', color: tokens.color.textDark }}>
          Collectors
        </Typography>
        <AdminNotificationBell />
      </Box>

      <Box sx={{ px: { xs: 2, sm: 3, md: 4 }, pt: 2.5, pb: 4 }}>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          sx={{
            mb: 2.5,
            minHeight: 0,
            '& .MuiTab-root': { textTransform: 'none', fontWeight: 700, fontSize: '0.85rem', minHeight: 0, py: 1 },
            '& .Mui-selected': { color: `${tokens.color.primary} !important` },
            '& .MuiTabs-indicator': { backgroundColor: tokens.color.primary },
          }}
        >
          <Tab label="All Collectors" value="collectors" icon={<PersonPin sx={{ fontSize: 18 }} />} iconPosition="start" />
          <Tab label="Reassign Members" value="reassign" icon={<SwapHoriz sx={{ fontSize: 18 }} />} iconPosition="start" />
        </Tabs>

        {/* ════════════════════════ COLLECTORS TAB ════════════════════════ */}
        {tab === 'collectors' && (
          <>
            <Card sx={{ borderRadius: tokens.radius.xl, p: 2.5, mb: 2.5, boxShadow: tokens.shadow.card }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.95rem', color: tokens.color.textDark, mb: 1.5 }}>
                Add a Collector
              </Typography>

              {createSuccess && (
                <Alert severity="success" sx={{ mb: 1.5, borderRadius: tokens.radius.md, fontSize: '0.85rem' }}>
                  {createSuccess}
                </Alert>
              )}
              {createError && (
                <Alert severity="error" sx={{ mb: 1.5, borderRadius: tokens.radius.md, fontSize: '0.85rem' }}>
                  {createError}
                </Alert>
              )}

              <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <TextField
                  label="Name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  size="small"
                  sx={{ flex: '1 1 220px' }}
                  InputProps={{ sx: inputSx }}
                />
                <TextField
                  label="Phone (optional)"
                  placeholder="+256700123456"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  size="small"
                  sx={{ flex: '1 1 200px' }}
                  InputProps={{ sx: inputSx }}
                />
                <Button
                  variant="contained"
                  startIcon={createLoading ? <CircularProgress size={14} color="inherit" /> : <Add sx={{ fontSize: 18 }} />}
                  onClick={handleCreateCollector}
                  disabled={createLoading}
                  sx={{
                    bgcolor: tokens.color.primary, '&:hover': { bgcolor: tokens.color.secondary },
                    textTransform: 'none', fontWeight: 700, borderRadius: tokens.radius.md,
                    boxShadow: 'none', px: 2.5, height: 40,
                  }}
                >
                  {createLoading ? 'Adding…' : 'Add Collector'}
                </Button>
              </Box>
            </Card>

            {listSuccess && (
              <Alert severity="success" sx={{ mb: 2, borderRadius: tokens.radius.md }}>{listSuccess}</Alert>
            )}
            {collectorsError && (
              <Alert severity="error" sx={{ mb: 2, borderRadius: tokens.radius.md }}>{collectorsError}</Alert>
            )}

            <Paper sx={{ borderRadius: tokens.radius.xxl, overflow: 'hidden', boxShadow: tokens.shadow.card }}>
              <Box sx={{ px: 3, py: 2, borderBottom: `1px solid ${tokens.color.border}`, background: tokens.color.surfaceAlt }}>
                <Typography sx={{ fontWeight: 700, fontSize: '1rem', color: tokens.color.textDark }}>
                  All Collectors
                </Typography>
              </Box>

              {collectorsLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
                  <CircularProgress size={32} sx={{ color: tokens.color.primary }} />
                </Box>
              ) : collectors.length === 0 ? (
                <Box sx={{ py: 6, textAlign: 'center', color: tokens.color.textMuted }}>
                  <Typography>No collectors yet — add one above.</Typography>
                </Box>
              ) : (
                <TableContainer>
                  <Table>
                    <TableHead>
                      <TableRow sx={{ background: tokens.color.surfaceAlt }}>
                        <TableCell sx={headCellSx}>Collector</TableCell>
                        <TableCell sx={headCellSx}>Phone</TableCell>
                        <TableCell align="center" sx={headCellSx}>Members</TableCell>
                        <TableCell align="center" sx={headCellSx}>Status</TableCell>
                        <TableCell align="center" sx={headCellSx}>Actions</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {collectors.map((c, idx) => {
                        const isEditing = editingId === c.id;
                        const count = c.members_count ?? 0;
                        const hasMembers = count > 0;
                        return (
                          <TableRow key={c.id} sx={{ background: idx % 2 === 0 ? tokens.color.surface : tokens.color.surfaceAlt, verticalAlign: 'top' }}>
                            <TableCell sx={{ py: 1.5 }}>
                              {isEditing ? (
                                <TextField
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  size="small"
                                  autoFocus
                                  InputProps={{ sx: inputSx }}
                                />
                              ) : (
                                <Box display="flex" alignItems="center" gap={1.25}>
                                  <Avatar sx={{ bgcolor: avatarColor(idx), width: 32, height: 32, fontSize: '0.8rem', fontWeight: 700 }}>
                                    {getInitials(c.name)}
                                  </Avatar>
                                  <Typography sx={{ fontWeight: 600, fontSize: '0.85rem', color: tokens.color.textDark }}>
                                    {c.name}
                                  </Typography>
                                </Box>
                              )}
                            </TableCell>

                            <TableCell sx={{ py: 1.5 }}>
                              {isEditing ? (
                                <TextField
                                  value={editPhone}
                                  onChange={(e) => setEditPhone(e.target.value)}
                                  placeholder="+256700123456"
                                  size="small"
                                  InputProps={{ sx: inputSx }}
                                />
                              ) : (
                                <Typography sx={{ fontSize: '0.8rem', color: tokens.color.textMuted }}>
                                  {c.phone_number || '—'}
                                </Typography>
                              )}
                              {isEditing && editError && (
                                <Typography sx={{ fontSize: '0.72rem', color: tokens.color.danger, mt: 0.5 }}>
                                  {editError}
                                </Typography>
                              )}
                            </TableCell>

                            <TableCell align="center" sx={{ py: 1.5 }}>
                              <Chip
                                label={count}
                                size="small"
                                sx={{ fontWeight: 700, fontSize: '0.75rem', minWidth: 36 }}
                              />
                            </TableCell>

                            <TableCell align="center" sx={{ py: 1.5 }}>
                              {isEditing ? (
                                <FormControlLabel
                                  control={<Switch size="small" checked={editActive} onChange={(e) => setEditActive(e.target.checked)} />}
                                  label={<Typography sx={{ fontSize: '0.75rem' }}>{editActive ? 'Active' : 'Inactive'}</Typography>}
                                />
                              ) : (
                                <Chip
                                  label={c.is_active === false ? 'Inactive' : 'Active'}
                                  size="small"
                                  sx={{
                                    fontWeight: 700, fontSize: '0.7rem',
                                    bgcolor: c.is_active === false ? tokens.color.dangerPale : tokens.color.primaryPale,
                                    color: c.is_active === false ? tokens.color.danger : tokens.color.primary,
                                  }}
                                />
                              )}
                            </TableCell>

                            <TableCell align="center" sx={{ py: 1.5 }}>
                              {isEditing ? (
                                <Box display="flex" gap={0.5} justifyContent="center">
                                  <IconButton size="small" onClick={() => saveEdit(c.id)} disabled={editLoading} sx={{ color: tokens.color.success }}>
                                    {editLoading ? <CircularProgress size={16} /> : <Save sx={{ fontSize: 18 }} />}
                                  </IconButton>
                                  <IconButton size="small" onClick={cancelEdit} disabled={editLoading} sx={{ color: tokens.color.textMuted }}>
                                    <Close sx={{ fontSize: 18 }} />
                                  </IconButton>
                                </Box>
                              ) : (
                                <Box display="flex" gap={0.5} justifyContent="center">
                                  <Tooltip title="Manage / move members">
                                    <IconButton size="small" onClick={() => goManageMembers(c.id)} sx={{ color: tokens.color.primary }}>
                                      <GroupsOutlined sx={{ fontSize: 19 }} />
                                    </IconButton>
                                  </Tooltip>
                                  <Tooltip title="Edit collector">
                                    <IconButton size="small" onClick={() => startEdit(c)} sx={{ color: tokens.color.primary }}>
                                      <Edit sx={{ fontSize: 18 }} />
                                    </IconButton>
                                  </Tooltip>
                                  <Tooltip title={hasMembers ? `Move its ${count} member${count !== 1 ? 's' : ''} to another collector first` : 'Delete collector'}>
                                    <span>
                                      <IconButton
                                        size="small"
                                        onClick={() => askDelete(c)}
                                        disabled={hasMembers}
                                        sx={{ color: tokens.color.danger }}
                                      >
                                        <DeleteOutline sx={{ fontSize: 19 }} />
                                      </IconButton>
                                    </span>
                                  </Tooltip>
                                </Box>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Paper>
          </>
        )}

        {/* ═════════════════════ REASSIGN MEMBERS TAB ═════════════════════ */}
        {tab === 'reassign' && (
          <>
            <Card sx={{ borderRadius: tokens.radius.xl, p: 2.5, mb: 2.5, boxShadow: tokens.shadow.card }}>
              <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
                <FormControl size="small" sx={{ minWidth: 240, flex: '1 1 240px' }}>
                  <InputLabel>Collector</InputLabel>
                  <Select
                    label="Collector"
                    value={selectedCollectorId}
                    onChange={(e) => handleSelectCollector(e.target.value as number | '')}
                    sx={{ borderRadius: tokens.radius.md, bgcolor: tokens.color.surface }}
                  >
                    {collectors.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.name} ({c.members_count ?? 0})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>

                <TextField
                  placeholder="Search name, ID or phone…"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  size="small"
                  disabled={selectedCollectorId === ''}
                  sx={{ flex: '1 1 240px' }}
                  InputProps={{
                    startAdornment: <InputAdornment position="start"><Search sx={{ color: tokens.color.textMuted, fontSize: 19 }} /></InputAdornment>,
                    sx: inputSx,
                  }}
                />
              </Box>
            </Card>

            {actionSuccess && (
              <Alert severity="success" sx={{ mb: 2, borderRadius: tokens.radius.md }}>{actionSuccess}</Alert>
            )}
            {actionError && (
              <Alert severity="error" sx={{ mb: 2, borderRadius: tokens.radius.md }} onClose={() => setActionError(null)}>
                {actionError}
              </Alert>
            )}
            {membersError && (
              <Alert severity="error" sx={{ mb: 2, borderRadius: tokens.radius.md }}>{membersError}</Alert>
            )}
            {emptyNotice && (
              <Alert
                severity="info"
                sx={{ mb: 2, borderRadius: tokens.radius.md }}
                action={
                  <Button color="inherit" size="small" onClick={() => askDelete(emptyNotice)} sx={{ textTransform: 'none', fontWeight: 700 }}>
                    Delete collector
                  </Button>
                }
              >
                "{emptyNotice.name}" has no members left. You can delete it now.
              </Alert>
            )}

            {selectedCollectorId === '' ? (
              <Paper sx={{ borderRadius: tokens.radius.xxl, boxShadow: tokens.shadow.card, py: 6, textAlign: 'center', color: tokens.color.textMuted }}>
                <Typography>Select a collector to see and move its members.</Typography>
              </Paper>
            ) : (
              <>
                {/* Bulk toolbar */}
                <Card sx={{ borderRadius: tokens.radius.xl, p: 2, mb: 2, boxShadow: tokens.shadow.card }}>
                  <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
                    <FormControl size="small" sx={{ minWidth: 200 }}>
                      <InputLabel>Move to</InputLabel>
                      <Select
                        label="Move to"
                        value={bulkTarget}
                        onChange={(e) => setBulkTarget(e.target.value as number | '')}
                        sx={{ borderRadius: tokens.radius.md, bgcolor: tokens.color.surface }}
                      >
                        {targetOptions.map((c) => (
                          <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>

                    <Button
                      variant="outlined"
                      onClick={handleMoveSelected}
                      disabled={actionLoading || bulkTarget === '' || checked.size === 0}
                      sx={{ textTransform: 'none', fontWeight: 700, borderRadius: tokens.radius.md }}
                    >
                      Move selected ({checked.size})
                    </Button>

                    <Button
                      variant="outlined"
                      onClick={handleMoveAll}
                      disabled={actionLoading || bulkTarget === '' || (selectedCollector?.members_count ?? members.length) === 0}
                      sx={{ textTransform: 'none', fontWeight: 700, borderRadius: tokens.radius.md }}
                    >
                      Move all ({selectedCollector?.members_count ?? members.length})
                    </Button>

                    <Box sx={{ flex: 1 }} />

                    {pendingCount > 0 && (
                      <>
                        <Button
                          onClick={() => setPending({})}
                          disabled={actionLoading}
                          sx={{ textTransform: 'none', fontWeight: 600, color: tokens.color.textMuted }}
                        >
                          Discard
                        </Button>
                        <Button
                          variant="contained"
                          onClick={handleSavePending}
                          disabled={actionLoading}
                          startIcon={actionLoading ? <CircularProgress size={14} color="inherit" /> : <Save sx={{ fontSize: 18 }} />}
                          sx={{
                            bgcolor: tokens.color.primary, '&:hover': { bgcolor: tokens.color.secondary },
                            textTransform: 'none', fontWeight: 700, borderRadius: tokens.radius.md, boxShadow: 'none',
                          }}
                        >
                          Save changes ({pendingCount})
                        </Button>
                      </>
                    )}
                  </Box>
                </Card>

                {/* Members table */}
                <Paper sx={{ borderRadius: tokens.radius.xxl, overflow: 'hidden', boxShadow: tokens.shadow.card }}>
                  <Box sx={{ px: 3, py: 2, borderBottom: `1px solid ${tokens.color.border}`, background: tokens.color.surfaceAlt }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '1rem', color: tokens.color.textDark }}>
                      Members of {selectedCollector?.name}
                      {!membersLoading && (
                        <Typography component="span" sx={{ ml: 1, fontSize: '0.8rem', color: tokens.color.textMuted, fontWeight: 600 }}>
                          ({members.length} shown)
                        </Typography>
                      )}
                    </Typography>
                  </Box>

                  {membersLoading ? (
                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
                      <CircularProgress size={32} sx={{ color: tokens.color.primary }} />
                    </Box>
                  ) : members.length === 0 ? (
                    <Box sx={{ py: 6, textAlign: 'center', color: tokens.color.textMuted }}>
                      <Typography>{debouncedSearch ? 'No members match your search.' : 'This collector has no members.'}</Typography>
                    </Box>
                  ) : (
                    <TableContainer>
                      <Table>
                        <TableHead>
                          <TableRow sx={{ background: tokens.color.surfaceAlt }}>
                            <TableCell padding="checkbox" sx={{ borderBottom: `2px solid ${tokens.color.border}` }}>
                              <Checkbox
                                checked={allVisibleChecked}
                                indeterminate={someVisibleChecked}
                                onChange={toggleAllVisible}
                              />
                            </TableCell>
                            <TableCell sx={headCellSx}>Member</TableCell>
                            <TableCell sx={headCellSx}>Phone</TableCell>
                            <TableCell sx={headCellSx}>Move this member to</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {members.map((m, idx) => (
                            <TableRow
                              key={m.id}
                              selected={checked.has(m.id)}
                              sx={{ background: idx % 2 === 0 ? tokens.color.surface : tokens.color.surfaceAlt }}
                            >
                              <TableCell padding="checkbox">
                                <Checkbox checked={checked.has(m.id)} onChange={() => toggleChecked(m.id)} />
                              </TableCell>
                              <TableCell>
                                <Box display="flex" alignItems="center" gap={1.25}>
                                  <Avatar sx={{ bgcolor: avatarColor(idx), width: 32, height: 32, fontSize: '0.8rem', fontWeight: 700 }}>
                                    {getInitials(m.name || '?')}
                                  </Avatar>
                                  <Box>
                                    <Box display="flex" alignItems="center" gap={0.75}>
                                      <Typography sx={{ fontWeight: 600, fontSize: '0.85rem', color: tokens.color.textDark }}>
                                        {m.name}
                                      </Typography>
                                      {!m.is_active_member && (
                                        <Chip label="Inactive" size="small" sx={{ height: 18, fontSize: '0.65rem', fontWeight: 700 }} />
                                      )}
                                    </Box>
                                    <Typography sx={{ fontSize: '0.7rem', color: tokens.color.textMuted, fontFamily: 'monospace' }}>
                                      {m.membership_id}
                                    </Typography>
                                  </Box>
                                </Box>
                              </TableCell>
                              <TableCell>
                                <Typography sx={{ fontSize: '0.8rem', color: tokens.color.textMuted }}>
                                  {m.phone_number || '—'}
                                </Typography>
                              </TableCell>
                              <TableCell sx={{ minWidth: 200 }}>
                                <FormControl size="small" fullWidth>
                                  <Select
                                    displayEmpty
                                    value={pending[m.id] ?? ''}
                                    onChange={(e) => handlePendingChange(m.id, e.target.value as number | '')}
                                    sx={{
                                      borderRadius: tokens.radius.md, fontSize: '0.82rem', bgcolor: tokens.color.surface,
                                      ...(pending[m.id] ? { outline: `2px solid ${tokens.color.primaryLight}` } : {}),
                                    }}
                                  >
                                    <MenuItem value=""><em>Keep here</em></MenuItem>
                                    {targetOptions.map((c) => (
                                      <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>
                                    ))}
                                  </Select>
                                </FormControl>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  )}
                </Paper>
              </>
            )}
          </>
        )}
      </Box>

      {/* Shared confirm dialog */}
      <Dialog open={!!confirm} onClose={closeConfirm} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>{confirm?.title}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: '0.9rem' }}>{confirm?.message}</DialogContentText>
          {confirmError && (
            <Alert severity="error" sx={{ mt: 2, borderRadius: tokens.radius.md }}>{confirmError}</Alert>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closeConfirm} disabled={confirmBusy} sx={{ textTransform: 'none', fontWeight: 600 }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={runConfirm}
            disabled={confirmBusy}
            startIcon={confirmBusy ? <CircularProgress size={14} color="inherit" /> : undefined}
            sx={{
              bgcolor: tokens.color.primary, '&:hover': { bgcolor: tokens.color.secondary },
              textTransform: 'none', fontWeight: 700, boxShadow: 'none',
            }}
          >
            {confirm?.confirmLabel}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}