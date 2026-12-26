import { Icon } from './Icon';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  kind: ToastKind;
  text: string;
}

interface ToastProps {
  toast: ToastMessage;
  onClose: () => void;
}

export function Toast({ toast, onClose }: ToastProps) {
  const iconName =
    toast.kind === 'success' ? 'check-circle' : toast.kind === 'error' ? 'alert' : 'info';

  return (
    <div className={`toast toast--${toast.kind}`} role="status" aria-live="polite">
      <span className="toast-icon">
        <Icon name={iconName} size={20} />
      </span>
      <span className="toast-text">{toast.text}</span>
      <button type="button" className="toast-close" onClick={onClose} aria-label="Закрыть уведомление">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
