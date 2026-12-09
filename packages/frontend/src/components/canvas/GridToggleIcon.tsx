import { Grid3X3, Square } from 'lucide-react';

import { CANVAS_UI_ANIMATION_CLASSES } from '@/lib/constants/ui-dimensions';
import { cn } from '@/lib/utils';

export interface GridToggleIconProps {
  isGridVisible: boolean;
}

export function GridToggleIcon({ isGridVisible }: GridToggleIconProps) {
  return (
    <span className="relative h-4 w-4">
      <Grid3X3
        className={cn(
          CANVAS_UI_ANIMATION_CLASSES.iconSwap,
          isGridVisible
            ? CANVAS_UI_ANIMATION_CLASSES.iconVisible
            : CANVAS_UI_ANIMATION_CLASSES.iconHiddenLeft,
        )}
      />
      <Square
        className={cn(
          CANVAS_UI_ANIMATION_CLASSES.iconSwap,
          isGridVisible
            ? CANVAS_UI_ANIMATION_CLASSES.iconHiddenRight
            : CANVAS_UI_ANIMATION_CLASSES.iconVisible,
        )}
      />
    </span>
  );
}

export default GridToggleIcon;