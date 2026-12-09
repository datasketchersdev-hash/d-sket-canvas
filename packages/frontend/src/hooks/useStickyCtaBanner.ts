/**
 * useStickyCtaBanner — #1204 MVVM ViewModel
 *
 * StickyCtaBanner 컴포넌트의 비즈니스 로직 캡슐화:
 * - window scroll 구독 → 80vh 초과 시 visible=true 토글
 * - passive listener + cleanup
 *
 * View(StickyCtaBanner.tsx) 는 이 훅의 visible 만 소비.
 */

import { useEffect, useState } from 'react';

export interface UseStickyCtaBannerResult {
  visible: boolean;
}

export function useStickyCtaBanner(): UseStickyCtaBannerResult {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => setVisible(window.scrollY > window.innerHeight * 0.8);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return { visible };
}
