/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * Operation Icon Component
 * Displays icons for different history operation types
 */

import {
  Plus,
  Pencil,
  Trash2,
  Move,
  Link,
  Unlink,
  Settings,
  Layers,
  type LucideIcon,
} from 'lucide-react';

import type { HistoryOperationType } from '@/types/history';
import { cn } from '@/lib/utils';

/**
 * Operation icon configuration
 */
interface OperationIconConfig {
  icon: LucideIcon;
  color: string;
  bgColor: string;
}

/**
 * Icon mapping for operation types
 */
const operationIcons: Record<HistoryOperationType, OperationIconConfig> = {
  'node:create': {
    icon: Plus,
    color: 'text-green-600 dark:text-green-400',
    bgColor: 'bg-green-100 dark:bg-green-900/30',
  },
  'node:update': {
    icon: Pencil,
    color: 'text-blue-600 dark:text-blue-400',
    bgColor: 'bg-blue-100 dark:bg-blue-900/30',
  },
  'node:delete': {
    icon: Trash2,
    color: 'text-red-600 dark:text-red-400',
    bgColor: 'bg-red-100 dark:bg-red-900/30',
  },
  'node:move': {
    icon: Move,
    color: 'text-purple-600 dark:text-purple-400',
    bgColor: 'bg-purple-100 dark:bg-purple-900/30',
  },
  'edge:create': {
    icon: Link,
    color: 'text-green-600 dark:text-green-400',
    bgColor: 'bg-green-100 dark:bg-green-900/30',
  },
  'edge:update': {
    icon: Pencil,
    color: 'text-blue-600 dark:text-blue-400',
    bgColor: 'bg-blue-100 dark:bg-blue-900/30',
  },
  'edge:delete': {
    icon: Unlink,
    color: 'text-red-600 dark:text-red-400',
    bgColor: 'bg-red-100 dark:bg-red-900/30',
  },
  'canvas:update': {
    icon: Settings,
    color: 'text-gray-600 dark:text-gray-400',
    bgColor: 'bg-gray-100 dark:bg-gray-900/30',
  },
  'batch': {
    icon: Layers,
    color: 'text-orange-600 dark:text-orange-400',
    bgColor: 'bg-orange-100 dark:bg-orange-900/30',
  },
};

interface OperationIconProps {
  type: HistoryOperationType;
  size?: 'sm' | 'md' | 'lg';
  showBackground?: boolean;
  className?: string;
}

/**
 * Operation Icon component
 * Displays an icon representing a history operation type
 */
export function OperationIcon({
  type,
  size = 'md',
  showBackground = true,
  className,
}: OperationIconProps) {
  const config = operationIcons[type] || operationIcons['canvas:update'];
  const Icon = config.icon;

  const sizeClasses = {
    sm: 'w-6 h-6',
    md: 'w-8 h-8',
    lg: 'w-10 h-10',
  };

  const iconSizeClasses = {
    sm: 'w-3 h-3',
    md: 'w-4 h-4',
    lg: 'w-5 h-5',
  };

  if (!showBackground) {
    return (
      <Icon
        className={cn(iconSizeClasses[size], config.color, className)}
      />
    );
  }

  return (
    <div
      className={cn(
        'flex items-center justify-center rounded-lg',
        sizeClasses[size],
        config.bgColor,
        className
      )}
    >
      <Icon className={cn(iconSizeClasses[size], config.color)} />
    </div>
  );
}

/**
 * Get operation label for display
 */
export function getOperationDisplayLabel(type: HistoryOperationType): string {
  const labels: Record<HistoryOperationType, string> = {
    'node:create': 'Created',
    'node:update': 'Updated',
    'node:delete': 'Deleted',
    'node:move': 'Moved',
    'edge:create': 'Connected',
    'edge:update': 'Updated',
    'edge:delete': 'Disconnected',
    'canvas:update': 'Canvas updated',
    'batch': 'Multiple changes',
  };
  return labels[type] || 'Changed';
}

export default OperationIcon;
