import React, { useEffect } from 'react';
import { Toaster, resolveValue, toast, useToasterStore } from 'react-hot-toast';
import type { Toast } from 'react-hot-toast';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import {
  MAX_VISIBLE_TOASTS,
  TOAST_AUTO_CLOSE_MS,
  type ToastVariant,
} from '../utils/toast';

const VARIANT_STYLES: Record<
  ToastVariant,
  { accent: string; iconBg: string; Icon: React.ElementType }
> = {
  success: {
    accent: '#1A7F4B',
    iconBg: '#E6F5ED',
    Icon: CheckCircle2,
  },
  error: {
    accent: '#C0392B',
    iconBg: '#FDECEA',
    Icon: XCircle,
  },
  warning: {
    accent: '#D97706',
    iconBg: '#FEF3C7',
    Icon: AlertTriangle,
  },
  info: {
    accent: '#2563EB',
    iconBg: '#EFF6FF',
    Icon: Info,
  },
};

function getToastVariant(t: Toast): ToastVariant {
  const cls = t.className ?? '';
  if (cls.includes('hh-toast--warning')) return 'warning';
  if (cls.includes('hh-toast--info')) return 'info';
  if (cls.includes('hh-toast--error') || t.type === 'error') return 'error';
  if (cls.includes('hh-toast--success') || t.type === 'success') return 'success';
  return 'info';
}

const ToastCard: React.FC<{ t: Toast; isPaused: boolean }> = ({ t, isPaused }) => {
  const variant = getToastVariant(t);
  const { accent, iconBg, Icon } = VARIANT_STYLES[variant];
  const duration = t.duration && Number.isFinite(t.duration) ? t.duration : TOAST_AUTO_CLOSE_MS;

  return (
    <div
      className="hh-toast-card"
      role={t.ariaProps.role}
      aria-live={t.ariaProps['aria-live']}
      style={{
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        minWidth: '280px',
        maxWidth: '380px',
        padding: '12px 14px 14px 14px',
        backgroundColor: '#FFFFFF',
        color: '#1B2B24',
        borderRadius: '12px',
        border: '1px solid #E4ECE7',
        borderLeft: `4px solid ${accent}`,
        boxShadow:
          '0 10px 28px rgba(27, 43, 36, 0.12), 0 2px 6px rgba(27, 43, 36, 0.06)',
        fontFamily: "'Poppins', 'Segoe UI', sans-serif",
        fontSize: '0.85rem',
        fontWeight: 500,
        lineHeight: 1.45,
        pointerEvents: 'auto',
        opacity: t.visible ? 1 : 0,
        transform: t.visible ? 'translateY(0) scale(1)' : 'translateY(-6px) scale(0.98)',
        transition: 'opacity 180ms ease, transform 180ms ease',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: '28px',
          height: '28px',
          borderRadius: '8px',
          backgroundColor: iconBg,
          color: accent,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Icon size={17} strokeWidth={2.2} />
      </span>

      <div style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>
        {resolveValue(t.message, t)}
      </div>

      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => toast.dismiss(t.id)}
        style={{
          background: 'transparent',
          border: 'none',
          padding: '4px',
          margin: '-2px -4px -2px 0',
          borderRadius: '6px',
          color: '#7A9287',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <X size={15} strokeWidth={2} />
      </button>

      {t.type !== 'loading' && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: '3px',
            backgroundColor: 'rgba(27, 43, 36, 0.06)',
          }}
        >
          <div
            className="hh-toast-progress"
            style={{
              height: '100%',
              width: '100%',
              backgroundColor: accent,
              opacity: 0.85,
              animationDuration: `${duration}ms`,
              animationPlayState: isPaused ? 'paused' : 'running',
            }}
          />
        </div>
      )}
    </div>
  );
};

/**
 * Global toast container with Poppins typography, 12px rounded corners,
 * coloured left border per variant, thin bottom progress bar, 3.5s autoClose,
 * pause-on-hover, and max 3 stacked toasts.
 */
export const AppToaster: React.FC = () => {
  const { toasts, pausedAt } = useToasterStore();

  useEffect(() => {
    toasts
      .filter((t) => t.visible)
      .filter((_, index) => index >= MAX_VISIBLE_TOASTS)
      .forEach((t) => toast.dismiss(t.id));
  }, [toasts]);

  return (
    <Toaster
      position="top-right"
      gutter={10}
      containerClassName="hh-toast-stack"
      containerStyle={{ top: 18, right: 18 }}
      toastOptions={{
        duration: TOAST_AUTO_CLOSE_MS,
        success: { duration: TOAST_AUTO_CLOSE_MS },
        error: { duration: TOAST_AUTO_CLOSE_MS },
        blank: { duration: TOAST_AUTO_CLOSE_MS },
      }}
    >
      {(t) => <ToastCard t={t} isPaused={Boolean(pausedAt)} />}
    </Toaster>
  );
};

export default AppToaster;
