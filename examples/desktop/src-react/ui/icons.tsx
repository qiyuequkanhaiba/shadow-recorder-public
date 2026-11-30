import {
  AlertTriangle,
  AppWindow,
  Check,
  CheckCircle2,
  Cpu,
  Flag,
  HelpCircle,
  Info,
  Keyboard,
  MousePointerClick,
  ScrollText,
  ToggleLeft,
  Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';

export function ActionKindIcon({
  kind,
  size = 13,
}: {
  kind?: string;
  size?: number;
}): ReactNode {
  const k = (kind ?? '').toLowerCase();
  if (k.includes('scroll')) return <ScrollText size={size} aria-hidden="true" />;
  if (k.includes('type') || k.includes('input') || k.includes('key')) {
    return <Keyboard size={size} aria-hidden="true" />;
  }
  if (k.includes('switch') || k.includes('window')) {
    return <AppWindow size={size} aria-hidden="true" />;
  }
  if (k.includes('toggle') || k.includes('select') || k.includes('check')) {
    return <ToggleLeft size={size} aria-hidden="true" />;
  }
  if (k.includes('shortcut')) return <Zap size={size} aria-hidden="true" />;
  if (k.includes('manual') || k.includes('defect')) {
    return <Flag size={size} aria-hidden="true" />;
  }
  if (k.includes('click')) return <MousePointerClick size={size} aria-hidden="true" />;
  return <Zap size={size} aria-hidden="true" />;
}

export function OutcomeStatusIcon({
  status,
  size = 12,
}: {
  status?: string;
  size?: number;
}): ReactNode {
  switch (status) {
    case 'confirmed':
      return <Check size={size} aria-hidden="true" />;
    case 'candidate':
      return <AlertTriangle size={size} aria-hidden="true" />;
    case 'ambiguous':
      return <HelpCircle size={size} aria-hidden="true" />;
    case 'incomplete':
      return <CheckCircle2 size={size} aria-hidden="true" />;
    case 'observerDegraded':
      return <Cpu size={size} aria-hidden="true" />;
    case 'legacyUnknown':
    default:
      return <Info size={size} aria-hidden="true" />;
  }
}
