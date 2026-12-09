import { useEffect, useRef, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/** 타입 변환 서브메뉴에서 제공하는 변환 대상 타입 목록 */
const CONVERTIBLE_TYPES_LENGTH = 4;

export function useNodeContextMenu({
  isOpen,
  position,
  onClose,
  showConvertMenu: _externalShowConvert,
  showColorMenu: _externalShowColor,
}: {
  isOpen: boolean;
  position: { x: number; y: number };
  onClose: () => void;
  showConvertMenu?: boolean;
  showColorMenu?: boolean;
}) {
  const { t } = useTranslation('canvas');
  const menuRef = useRef<HTMLDivElement>(null);
  const [showConvertMenu, setShowConvertMenu] = useState(false);
  const [showColorMenu, setShowColorMenu] = useState(false);

  // 메뉴가 닫힐 때 서브메뉴 상태 초기화
  useEffect(() => {
    if (!isOpen) {
      setShowConvertMenu(false);
      setShowColorMenu(false);
    }
  }, [isOpen]);

  // 바깥 클릭/터치 시 닫기
  useEffect(() => {
    if (!isOpen) return;

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleOutside, true);
    document.addEventListener('touchstart', handleOutside, true);

    return () => {
      document.removeEventListener('mousedown', handleOutside, true);
      document.removeEventListener('touchstart', handleOutside, true);
    };
  }, [isOpen, onClose]);

  // ESC 키로 닫기 (접근성)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showConvertMenu) {
          setShowConvertMenu(false);
        } else if (showColorMenu) {
          setShowColorMenu(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, showConvertMenu, showColorMenu]);

  // 화면 경계 처리
  const { adjustedX, adjustedY } = useMemo(() => {
    const MENU_WIDTH = 192;
    const MARGIN = 8;
    const ITEM_HEIGHT = 44;
    const DIVIDER_HEIGHT = 1;
    const SUBMENU_HEADER_HEIGHT = 36;
    const COLOR_GRID_HEIGHT = 96;

    const MENU_HEIGHT = showColorMenu
      ? SUBMENU_HEADER_HEIGHT + DIVIDER_HEIGHT + COLOR_GRID_HEIGHT
      : showConvertMenu
        ? SUBMENU_HEADER_HEIGHT + DIVIDER_HEIGHT + CONVERTIBLE_TYPES_LENGTH * ITEM_HEIGHT
        : 6 * ITEM_HEIGHT + 3 * DIVIDER_HEIGHT;

    return {
      adjustedX: Math.min(position.x, window.innerWidth - MENU_WIDTH - MARGIN),
      adjustedY: Math.min(position.y, window.innerHeight - MENU_HEIGHT - MARGIN),
    };
  }, [position.x, position.y, showColorMenu, showConvertMenu]);

  return {
    t,
    menuRef,
    showConvertMenu,
    setShowConvertMenu,
    showColorMenu,
    setShowColorMenu,
    adjustedX,
    adjustedY,
  };
}
