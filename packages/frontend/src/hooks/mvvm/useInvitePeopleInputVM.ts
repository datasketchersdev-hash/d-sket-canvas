/**
 * InvitePeopleInput ViewModel
 * 초대 이메일 검색 API를 뷰모델로 추상화.
 */
import { useCallback, useRef, useState } from 'react';

import { permissionApi } from '@/lib/api/permission';

export interface UserSuggestion {
  id: string;
  email: string;
  name: string;
  avatar?: string;
}

export interface UseInvitePeopleInputVMResult {
  suggestions: UserSuggestion[];
  isLoadingSuggestions: boolean;
  searchUsersByEmail: (email: string) => Promise<void>;
  clearSuggestions: () => void;
}

export function useInvitePeopleInputVM(): UseInvitePeopleInputVMResult {
  const [suggestions, setSuggestions] = useState<UserSuggestion[]>([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const requestIdRef = useRef(0);

  const searchUsersByEmail = useCallback(async (email: string) => {
    const trimmed = email.trim();
    if (!trimmed) {
      setSuggestions([]);
      return;
    }

    const requestId = ++requestIdRef.current;

    setIsLoadingSuggestions(true);

    try {
      const response = await permissionApi.searchUsersByEmail(trimmed);
      if (requestId !== requestIdRef.current) {
        return;
      }
      setSuggestions(response.users);
    } catch {
      if (requestId === requestIdRef.current) {
        setSuggestions([]);
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoadingSuggestions(false);
      }
    }
  }, []);

  const clearSuggestions = useCallback(() => {
    requestIdRef.current += 1;
    setSuggestions([]);
    setIsLoadingSuggestions(false);
  }, []);

  return {
    suggestions,
    isLoadingSuggestions,
    searchUsersByEmail,
    clearSuggestions,
  };
}
