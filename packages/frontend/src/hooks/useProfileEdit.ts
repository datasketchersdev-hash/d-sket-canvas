/**
 * useProfileEdit
 * 프로필 이름/아바타 수정, 저장, 유효성 검증 상태 관리
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/store/authStore';
import { updateProfile, changePassword } from '@/lib/api/auth';
import { uploadFile } from '@/lib/api/file';
import { logger } from '@/lib/logger';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ProfileMessage {
  type: 'success' | 'error';
  text: string;
}

export interface UseProfileEditReturn {
  // Avatar
  fileInputRef: React.RefObject<HTMLInputElement>;
  avatarUploading: boolean;
  /** 업로드 진행률 0-100, 업로드 중이 아닌 경우 null (#321) */
  avatarUploadProgress: number | null;
  handleAvatarUpload: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;

  // Name edit
  editName: string;
  isEditingName: boolean;
  profileSaving: boolean;
  profileMsg: ProfileMessage | null;
  setEditName: (name: string) => void;
  setIsEditingName: (editing: boolean) => void;
  handleSaveName: () => Promise<void>;

  // Password change
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  showCurrentPw: boolean;
  showNewPw: boolean;
  pwSaving: boolean;
  pwMsg: ProfileMessage | null;
  /** #307: 변경 확인 모달 표시 여부 */
  pwConfirmOpen: boolean;
  setCurrentPassword: (v: string) => void;
  setNewPassword: (v: string) => void;
  setConfirmPassword: (v: string) => void;
  setShowCurrentPw: (v: boolean) => void;
  setShowNewPw: (v: boolean) => void;
  setPwConfirmOpen: (open: boolean) => void;
  /** 유효성 검사 후 확인 모달 열기 */
  handleChangePassword: () => void;
  /** 모달 확인 후 실제 변경 실행 */
  handleConfirmChangePassword: () => Promise<void>;

  // User metadata
  isOAuthUser: boolean;
}

// ─── Password complexity validation ──────────────────────────────────────────

/**
 * #864: 비밀번호 복잡성 검증 정규식
 * 8자 이상, 대문자·소문자·숫자·특수문자 각 1개 이상
 */
const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()\-_=+\[\]{};':"\\|,.<>/?]).{8,}$/;

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useProfileEdit(): UseProfileEditReturn {
  const { t } = useTranslation('settings');
  const { user, setUser } = useAuthStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Name edit state ──
  const [editName, setEditName] = useState(user?.name ?? '');
  const [isEditingName, setIsEditingName] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<ProfileMessage | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarUploadProgress, setAvatarUploadProgress] = useState<number | null>(null);

  // ── Password change state ──
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<ProfileMessage | null>(null);
  const [pwConfirmOpen, setPwConfirmOpen] = useState(false);

  // 외부에서 user 변경 시 editName 동기화
  useEffect(() => {
    if (user?.name && !isEditingName) setEditName(user.name);
  }, [user?.name, isEditingName]);

  // 메시지 자동 해제 (4초)
  useEffect(() => {
    if (!profileMsg) return;
    const timer = setTimeout(() => setProfileMsg(null), 4000);
    return () => clearTimeout(timer);
  }, [profileMsg]);

  useEffect(() => {
    if (!pwMsg) return;
    const timer = setTimeout(() => setPwMsg(null), 4000);
    return () => clearTimeout(timer);
  }, [pwMsg]);

  // ── Name save ──
  const handleSaveName = useCallback(async () => {
    const trimmed = editName.trim();
    if (!trimmed || trimmed === user?.name) {
      setIsEditingName(false);
      return;
    }
    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const updated = await updateProfile({ name: trimmed });
      setUser({ ...user!, ...updated });
      setProfileMsg({ type: 'success', text: t('profile.nameChanged') });
      setIsEditingName(false);
    } catch (err) {
      logger.error('Failed to update name:', err);
      setProfileMsg({ type: 'error', text: t('profile.nameError') });
    } finally {
      setProfileSaving(false);
    }
  }, [editName, user, setUser, t]);

  // ── Avatar upload ──
  const handleAvatarUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      if (!file.type.startsWith('image/')) {
        setProfileMsg({ type: 'error', text: t('profile.avatarTypeError') });
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setProfileMsg({ type: 'error', text: t('profile.avatarSizeError') });
        return;
      }

      setAvatarUploading(true);
      setAvatarUploadProgress(0);
      setProfileMsg(null);
      try {
        const uploadResult = await uploadFile(file, {
          onProgress: (progress) => setAvatarUploadProgress(progress),
        });
        const avatarUrl = uploadResult.url || `/api/v1/files/${uploadResult.file.id}`;
        const updated = await updateProfile({ avatar: avatarUrl });
        setUser({ ...user!, ...updated });
        setProfileMsg({ type: 'success', text: t('profile.avatarChanged') });
      } catch (err) {
        logger.error('Failed to upload avatar:', err);
        setProfileMsg({ type: 'error', text: t('profile.avatarError') });
      } finally {
        setAvatarUploading(false);
        setAvatarUploadProgress(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [user, setUser, t],
  );

  // ── Password: validate + open confirm modal (#307, #864) ──
  const handleChangePassword = useCallback(() => {
    setPwMsg(null);
    if (!currentPassword || !newPassword) {
      setPwMsg({ type: 'error', text: t('profile.password.allRequired') });
      return;
    }
    if (!PASSWORD_REGEX.test(newPassword)) {
      setPwMsg({
        type: 'error',
        text: t(
          'profile.password.complexity',
          '비밀번호는 8자 이상, 대소문자·숫자·특수문자를 포함해야 합니다',
        ),
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: 'error', text: t('profile.password.mismatch') });
      return;
    }
    setPwConfirmOpen(true);
  }, [currentPassword, newPassword, confirmPassword, t]);

  // ── Password: execute after modal confirm (#307) ──
  const handleConfirmChangePassword = useCallback(async () => {
    setPwConfirmOpen(false);
    setPwSaving(true);
    try {
      await changePassword(currentPassword, newPassword);
      setPwMsg({ type: 'success', text: t('profile.password.changed') });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      logger.error('Failed to change password:', err);
      const msg =
        err instanceof Error && err.message.includes('incorrect')
          ? t('profile.password.incorrectCurrent')
          : t('profile.password.error');
      setPwMsg({ type: 'error', text: msg });
    } finally {
      setPwSaving(false);
    }
  }, [currentPassword, newPassword, t]);

  const isOAuthUser = !!(user?.provider && user.provider !== 'local');

  return {
    fileInputRef,
    avatarUploading,
    avatarUploadProgress,
    handleAvatarUpload,
    editName,
    isEditingName,
    profileSaving,
    profileMsg,
    setEditName,
    setIsEditingName,
    handleSaveName,
    currentPassword,
    newPassword,
    confirmPassword,
    showCurrentPw,
    showNewPw,
    pwSaving,
    pwMsg,
    pwConfirmOpen,
    setCurrentPassword,
    setNewPassword,
    setConfirmPassword,
    setShowCurrentPw,
    setShowNewPw,
    setPwConfirmOpen,
    handleChangePassword,
    handleConfirmChangePassword,
    isOAuthUser,
  };
}
