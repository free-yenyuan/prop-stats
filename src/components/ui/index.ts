/**
 * PropStats Shared UI Primitives (Dark Trading Terminal)
 *
 * Tailwind v4 theme classes (defined in `src/index.css`):
 * - Surfaces: `bg-canvas`, `bg-sidebar`, `bg-surface-1`, `bg-surface-2`, `bg-surface-3`, `bg-surface-4`
 * - Borders:  `border-line-subtle`, `border-line`, `border-line-strong`, `border-line-accent`
 * - Ink:      `text-ink` (`text-ink-1`), `text-ink-2`, `text-ink-3` (`text-ink-muted`, #909CAC, 6.22:1 on surface-2);
 *             `text-ink-4` is decorative/disabled icons only (never readable text)
 * - Semantic: `text-accent` / `bg-accent` / `bg-accent-soft` / `border-accent-line` (#E6B45C)
 *             `text-profit` / `bg-profit` / `bg-profit-soft` / `border-profit-line` (#43D19A)
 *             `text-loss`   / `bg-loss`   / `bg-loss-soft`   / `border-loss-line`   (#FF6B6B)
 *             `text-warning`/ `bg-warning`/ `bg-warning-soft`/ `border-warning-line`(#F2B65A)
 *             `text-info`   / `bg-info`   / `bg-info-soft`   / `border-info-line`   (#7FB4FF)
 * - Numeric:  `font-mono` / `num` / `tabular-nums`, `.micro-label`
 */

export { Logo, type LogoProps } from './Logo';
export { Spinner, type SpinnerProps } from './Spinner';
export {
  Button,
  IconButton,
  type ButtonProps,
  type IconButtonProps,
  type ButtonVariant,
  type ButtonSize,
} from './Button';
export {
  Badge,
  AccountStatusBadge,
  StatusBadge,
  type BadgeProps,
  type BadgeTone,
  type AccountStatusBadgeProps,
} from './Badge';
export {
  Panel,
  type PanelProps,
  type PanelPadding,
  type PanelTone,
} from './Panel';
export { PageHeader, type PageHeaderProps } from './PageHeader';
export {
  EmptyState,
  Skeleton,
  InlineError,
  type EmptyStateProps,
  type SkeletonProps,
  type InlineErrorProps,
} from './Feedback';
export {
  Tooltip,
  InfoHint,
  type TooltipProps,
  type TooltipSide,
  type InfoHintProps,
} from './Tooltip';
export {
  SegmentedControl,
  Tabs,
  type SegmentedControlProps,
  type SegmentedOption,
  type TabsProps,
  type TabItem,
} from './Tabs';
export {
  Field,
  Input,
  MoneyInput,
  PercentInput,
  DateInput,
  Select,
  Textarea,
  type ControlSize,
  type FieldProps,
  type InputProps,
  type MoneyInputProps,
  type PercentInputProps,
  type DateInputProps,
  type SelectProps,
  type SelectOption,
  type TextareaProps,
} from './Fields';
export { Sheet, type SheetProps, type SheetWidth } from './Sheet';
export { Modal, type ModalProps, type ModalSize } from './Modal';
export {
  ConfirmDialog,
  ConfirmProvider,
  useConfirm,
  type ConfirmDialogProps,
  type ConfirmOptions,
  type ConfirmTone,
} from './ConfirmDialog';
export {
  ToastProvider,
  useToast,
  type ToastApi,
  type ToastInput,
  type ToastAction,
  type ToastTone,
} from './Toast';
