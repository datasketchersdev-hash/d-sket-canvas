/**
 * useMobileUtilityBar Unit Tests — #1244, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 초기 isMoreOpen = false
 * 2. hasMoreItems — onImport/onExport/onSettings 존재 여부에 따른 true/false
 * 3. handleImport — setIsMoreOpen(false) 후 onImport 호출
 * 4. handleExport — setIsMoreOpen(false) 후 onExport 호출
 * 5. handleSettings — setIsMoreOpen(false) 후 onSettings 호출
 * 6. handleFitView — fitView({ padding: 0.2, duration: 300 }) 호출
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import type * as ReactI18nextModule from 'react-i18next';

const mockFitView = vi.fn();
vi.mock('@xyflow/react', () => ({
  useReactFlow: () => ({ fitView: mockFitView }),
}));

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactI18nextModule>();
  return { ...actual, useTranslation: () => ({ t: (k: string) => k }) };
});

vi.mock('@/store/meetingStore', () => ({
  useIsMeetingActive: () => false,
}));

import { useMobileUtilityBar } from '../useMobileUtilityBar';

const onImport = vi.fn();
const onExport = vi.fn();
const onSettings = vi.fn();

beforeEach(() => {
  onImport.mockReset();
  onExport.mockReset();
  onSettings.mockReset();
  mockFitView.mockReset();
});

describe('useMobileUtilityBar', () => {
  it('초기 isMoreOpen = false', () => {
    const { result } = renderHook(() => useMobileUtilityBar({}));
    expect(result.current.isMoreOpen).toBe(false);
  });

  it('hasMoreItems — 콜백 없으면 false', () => {
    const { result } = renderHook(() => useMobileUtilityBar({}));
    expect(result.current.hasMoreItems).toBe(false);
  });

  it('hasMoreItems — onImport 있으면 true', () => {
    const { result } = renderHook(() => useMobileUtilityBar({ onImport }));
    expect(result.current.hasMoreItems).toBe(true);
  });

  it('handleImport — isMoreOpen 닫고 onImport 호출', () => {
    const { result } = renderHook(() => useMobileUtilityBar({ onImport }));
    act(() => result.current.setIsMoreOpen(true));
    act(() => result.current.handleImport());
    expect(result.current.isMoreOpen).toBe(false);
    expect(onImport).toHaveBeenCalledOnce();
  });

  it('handleExport — isMoreOpen 닫고 onExport 호출', () => {
    const { result } = renderHook(() => useMobileUtilityBar({ onExport }));
    act(() => result.current.setIsMoreOpen(true));
    act(() => result.current.handleExport());
    expect(result.current.isMoreOpen).toBe(false);
    expect(onExport).toHaveBeenCalledOnce();
  });

  it('handleSettings — isMoreOpen 닫고 onSettings 호출', () => {
    const { result } = renderHook(() => useMobileUtilityBar({ onSettings }));
    act(() => result.current.setIsMoreOpen(true));
    act(() => result.current.handleSettings());
    expect(result.current.isMoreOpen).toBe(false);
    expect(onSettings).toHaveBeenCalledOnce();
  });

  it('handleFitView — fitView({ padding: 0.2, duration: 300 }) 호출', () => {
    const { result } = renderHook(() => useMobileUtilityBar({}));
    act(() => result.current.handleFitView());
    expect(mockFitView).toHaveBeenCalledWith({ padding: 0.2, duration: 300 });
  });
});
