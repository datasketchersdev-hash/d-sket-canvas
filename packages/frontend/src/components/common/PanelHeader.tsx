import type { ComponentType, ReactNode } from 'react';

import { EDITOR_PANEL_CLASSES } from '@/lib/constants/ui-dimensions';
import { cn } from '@/lib/utils';

export interface PanelHeaderProps {
  title: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  badge?: ReactNode;
  actions?: ReactNode;
  className?: string;
  titleClassName?: string;
  iconClassName?: string;
}

export function PanelHeader({
  title,
  icon: Icon,
  badge,
  actions,
  className,
  titleClassName,
  iconClassName,
}: PanelHeaderProps) {
  return (
    <div className={cn(EDITOR_PANEL_CLASSES.header, className)}>
      <div className="flex min-w-0 items-center gap-2">
        {Icon && (
          <Icon className={cn(EDITOR_PANEL_CLASSES.icon, 'shrink-0', iconClassName)} />
        )}
        <h2 className={cn(EDITOR_PANEL_CLASSES.title, 'truncate', titleClassName)}>
          {title}
        </h2>
        {badge}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}

export default PanelHeader;