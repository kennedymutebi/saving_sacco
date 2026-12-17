import { Link, useNavigate, useLocation } from 'react-router-dom';
import { notify } from '../utils/toast';
import {
  Box,
  Button,
  Drawer,
  Typography,
  useTheme,
  useMediaQuery,
  Divider,
} from '@mui/material';
import {
  Dashboard,
  Book,
  LibraryBooks,
  People,
  Description,
  Logout,
  Close,
  RemoveCircleOutline,
  Groups,
  Assessment,
  VpnKey,
  Forum,
  Campaign,
} from '@mui/icons-material';
import { useAuth } from '../context/AuthContext';
import { useAdminUnread } from '../context/AdminUnreadContext';

// ─── Shared Design Tokens (same as ViewSavingsPage & SavingsDashboard) ────────
const tokens = {
  color: {
    bg: '#1B2B24',              // sidebar deep green background
    bgHover: '#243D31',         // hover state
    bgActive: '#2D6A4F',        // active item background
    surface: '#F2F6F3',         // page background (reference)
    border: 'rgba(255,255,255,0.08)',
    primary: '#52B788',         // active text / accent
    primaryLight: '#74C69D',    // icon color on active
    text: 'rgba(255,255,255,0.92)',
    textMuted: 'rgba(255,255,255,0.45)',
    danger: '#C0392B',
    dangerHover: '#A93226',
    logo: '#52B788',
  },
  radius: {
    md: '12px',
    lg: '16px',
  },
  font: "'Poppins', 'Segoe UI', sans-serif",
};

// ─── Nav items config ─────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { id: 'dashboard',          label: 'Dashboard',       icon: Dashboard,       to: '/dashboard' },
  { id: 'ViewSavingsPage',    label: 'View Savings',    icon: LibraryBooks,    to: '/dashboard/ViewSavingsPage' },
  { id: 'AddSavingsPage',     label: 'Add Savings',     icon: Book,            to: '/dashboard/AddSavingsPage' },
  { id: 'WithdrawPage',       label: 'Withdraw',        icon: RemoveCircleOutline, to: '/dashboard/WithdrawPage' },
  { id: 'manage-members',     label: 'Add Member',      icon: People,          to: '/dashboard/manage-member' },
  { id: 'member-codes',       label: 'Member Codes',    icon: VpnKey,          to: '/dashboard/member-codes' },
  { id: 'MonthlySavingsPage', label: 'Start the Month', icon: Description,     to: '/dashboard/MonthlySavingsPage' },
  { id: 'CollectorsPage',     label: 'Collectors',      icon: Groups,          to: '/dashboard/CollectorsPage' },
  { id: 'ReportsPage',        label: 'Reports',         icon: Assessment,      to: '/dashboard/ReportsPage' },
  { id: 'messages',           label: 'Messages',        icon: Forum,           to: '/dashboard/messages' },
  { id: 'notifications',      label: 'Notifications',   icon: Campaign,        to: '/dashboard/notifications' },
];

// ─── Tab Component ─────────────────────────────────────────────────────────────
interface TabProps {
  id: string;
  label: string;
  IconComponent: React.ElementType;
  isActive: boolean;
  to: string;
  badgeCount?: number;
  onClick: () => void;
}

const NavTab: React.FC<TabProps> = ({ label, IconComponent, isActive, to, badgeCount = 0, onClick }) => (
  <Button
    component={Link}
    to={to}
    onClick={onClick}
    sx={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: 1.5,
      width: '100%',
      px: 2,
      py: 1.25,
      mb: 0.5,
      borderRadius: tokens.radius.md,
      textTransform: 'none',
      fontFamily: tokens.font,
      fontWeight: isActive ? 700 : 500,
      fontSize: '0.9rem',
      color: isActive ? '#fff' : tokens.color.textMuted,
      backgroundColor: isActive ? tokens.color.bgActive : 'transparent',
      boxShadow: isActive ? '0 4px 12px rgba(45,106,79,0.4)' : 'none',
      transition: 'all 0.18s ease',
      minHeight: 44,
      '&:hover': {
        backgroundColor: isActive ? tokens.color.bgActive : tokens.color.bgHover,
        color: '#fff',
      },
      // left accent bar for active
      position: 'relative',
      '&::before': isActive
        ? {
            content: '""',
            position: 'absolute',
            left: 0,
            top: '20%',
            height: '60%',
            width: 3,
            borderRadius: '0 4px 4px 0',
            backgroundColor: tokens.color.primary,
          }
        : {},
    }}
  >
    <IconComponent
      sx={{
        fontSize: 20,
        color: isActive ? tokens.color.primary : tokens.color.textMuted,
        flexShrink: 0,
        transition: 'color 0.18s',
      }}
    />
    <Typography
      sx={{
        fontSize: '0.875rem',
        fontWeight: isActive ? 700 : 500,
        color: 'inherit',
        letterSpacing: isActive ? 0.1 : 0,
        transition: 'all 0.18s',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {label}
    </Typography>
    {badgeCount > 0 && (
      <Box
        component="span"
        sx={{
          ml: 'auto',
          minWidth: 20,
          height: 20,
          px: 0.75,
          borderRadius: '10px',
          bgcolor: tokens.color.danger,
          color: '#fff',
          fontSize: '0.7rem',
          fontWeight: 700,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {badgeCount > 99 ? '99+' : badgeCount}
      </Box>
    )}
  </Button>
);

// ─── Sidebar Component ────────────────────────────────────────────────────────
interface SideNavbarProps {
  sideNavActive: boolean;
  handleSideNavActive: () => void;
}

const SideNavbar: React.FC<SideNavbarProps> = ({ sideNavActive, handleSideNavActive }) => {
  const theme = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const { logout } = useAuth();
  const { unreadMessages, openResetRequests } = useAdminUnread();

  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const isTablet = useMediaQuery(theme.breakpoints.between('md', 'lg'));

  // Derive the active nav id from the current URL instead of tracking it in
  // local state — state can drift from the real route (back/forward, direct
  // links, redirects, refresh). Sort by path length so a specific route like
  // '/dashboard/ViewSavingsPage' wins over the generic '/dashboard' match.
  const active = [...NAV_ITEMS]
    .sort((a, b) => b.to.length - a.to.length)
    .find((item) =>
      item.to === '/dashboard'
        ? location.pathname === '/dashboard'
        : location.pathname.startsWith(item.to)
    )?.id;

  const handleActive = () => {
    if (isMobile || isTablet) handleSideNavActive();
  };

  const handleLogout = () => {
    try {
      logout();
      notify.success('Signed out');
      navigate('/login', { replace: true });
    } catch {
      notify.error('Could not sign out. Try again.');
    }
  };

  const drawerWidth = isMobile ? 264 : 272;

  // ── Sidebar inner content ───────────────────────────────────────────────────
  const sidebarContent = (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        background: tokens.color.bg,
        fontFamily: tokens.font,
        overflowX: 'hidden',
        // safe area support for notched devices
        paddingTop: 'max(0px, env(safe-area-inset-top))',
        paddingBottom: 'max(0px, env(safe-area-inset-bottom))',
      }}
    >
      {/* ── Brand header ──────────────────────────────────────────────── */}
      <Box
        sx={{
          px: 2.5,
          pt: 3,
          pb: 2.5,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          {/* Logo container */}
          <Box
            sx={{
              width: 50,
              height: 50,
              borderRadius: tokens.radius.md,
              overflow: 'hidden',
              flexShrink: 0,
              border: `2px solid ${tokens.color.bgActive}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor: tokens.color.bgActive,
            }}
          >
            <img
              src="/logo.jpg"
              alt="TDAG logo"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              onError={(e) => {
                // fallback to initials if image fails
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
          </Box>
          <Box>
            <Typography
              sx={{
                fontWeight: 800,
                fontSize: '1.05rem',
                color: '#fff',
                letterSpacing: '-0.01em',
                lineHeight: 1.1,
              }}
            >
              TDAG
            </Typography>
            <Typography sx={{ fontSize: '0.68rem', color: tokens.color.textMuted, mt: 0.1 }}>
              Savings Platform
            </Typography>
          </Box>
        </Box>

        {/* Close button — mobile only */}
        {isMobile && (
          <Box
            component="button"
            onClick={handleSideNavActive}
            sx={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: tokens.color.textMuted,
              p: 0.5,
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              '&:hover': { color: '#fff', bgcolor: tokens.color.bgHover },
              transition: 'all 0.15s',
            }}
          >
            <Close sx={{ fontSize: 18 }} />
          </Box>
        )}
      </Box>

      <Divider sx={{ borderColor: tokens.color.border, mx: 2, mb: 1 }} />

      {/* ── Nav section label ─────────────────────────────────────────── */}
      <Typography
        sx={{
          fontSize: '0.65rem',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: 1.2,
          color: tokens.color.textMuted,
          px: 2.5,
          py: 1,
        }}
      >
        Navigation
      </Typography>

      {/* ── Nav items ─────────────────────────────────────────────────── */}
      <Box
        sx={{
          flex: 1,
          px: 1.5,
          overflowY: 'auto',
          overflowX: 'hidden',
          '&::-webkit-scrollbar': { width: 3 },
          '&::-webkit-scrollbar-thumb': {
            bgcolor: tokens.color.bgHover,
            borderRadius: 4,
          },
        }}
      >
        {NAV_ITEMS.map((item) => (
          <NavTab
            key={item.id}
            id={item.id}
            label={item.label}
            IconComponent={item.icon}
            isActive={active === item.id}
            to={item.to}
            badgeCount={
              item.id === 'messages'
                ? unreadMessages
                : item.id === 'member-codes'
                ? openResetRequests
                : 0
            }
            onClick={handleActive}
          />
        ))}
      </Box>

      {/* ── Footer ────────────────────────────────────────────────────── */}
      <Box sx={{ px: 1.5, pt: 2, pb: 2.5 }}>
        <Divider sx={{ borderColor: tokens.color.border, mb: 2 }} />
        <Button
          onClick={handleLogout}
          startIcon={<Logout sx={{ fontSize: 18 }} />}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            width: '100%',
            px: 2,
            py: 1.25,
            borderRadius: tokens.radius.md,
            textTransform: 'none',
            fontWeight: 600,
            fontSize: '0.875rem',
            fontFamily: tokens.font,
            color: '#fff',
            backgroundColor: tokens.color.danger,
            minHeight: 44,
            boxShadow: 'none',
            transition: 'all 0.18s ease',
            '&:hover': {
              backgroundColor: tokens.color.dangerHover,
              boxShadow: '0 4px 12px rgba(192,57,43,0.35)',
            },
          }}
        >
          Log Out
        </Button>
      </Box>
    </Box>
  );

  return (
    <Drawer
      variant={isMobile ? 'temporary' : 'persistent'}
      open={sideNavActive}
      onClose={isMobile ? handleSideNavActive : undefined}
      ModalProps={{ keepMounted: true }}
      sx={{
        width: sideNavActive ? drawerWidth : 0,
        flexShrink: 0,
        transition: 'width 0.3s ease',
        '& .MuiDrawer-paper': {
          width: drawerWidth,
          boxSizing: 'border-box',
          border: 'none',
          background: tokens.color.bg,
          overflowX: 'hidden',
          // subtle right shadow to lift sidebar off page
          boxShadow: '4px 0 24px rgba(0,0,0,0.18)',
          transition: 'all 0.3s ease',
        },
        // remove default MUI backdrop tint on mobile — use our own
        '& .MuiBackdrop-root': {
          backgroundColor: 'rgba(27,43,36,0.6)',
          backdropFilter: 'blur(2px)',
        },
      }}
    >
      {sidebarContent}
    </Drawer>
  );
};

export default SideNavbar;