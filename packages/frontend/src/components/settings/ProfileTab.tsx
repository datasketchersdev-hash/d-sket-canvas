/**
 * ProfileTab — 프로필 편집 탭
 * Settings.tsx 에서 분리 (#719)
 * #541: useProfileEdit 훅으로 상태/로직 추출
 */

import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@d-sket/design-system';
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  Camera,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  ShieldAlert,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@d-sket/design-system';
import { Avatar, AvatarImage, AvatarFallback, getInitials } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useAuthVM } from '@/hooks/mvvm/useAuthVM';
import { useProfileEdit } from '@/hooks/useProfileEdit';
import { TwoFactorSection } from './TwoFactorSection';

export function ProfileTab() {
  const { t } = useTranslation('settings');
  const { user } = useAuthVM();

  const {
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
  } = useProfileEdit();

  if (!user) return null;

  return (
    <div className="flex flex-col gap-4 sm:gap-6 max-w-2xl">
      {/* ── Profile Info + Avatar ── */}
      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-[var(--color-text-primary)] mb-6">
          {t('profile.title')}
        </h2>

        <div className="flex items-start gap-4 sm:gap-6 mb-4 sm:mb-6">
          {/* Avatar with upload overlay */}
          <div className="relative group">
            <Avatar size="xl">
              {user.avatar && <AvatarImage src={user.avatar} alt={user.name} />}
              <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
            </Avatar>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarUploading}
              aria-label={t('profile.changeAvatar')}
              className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none"
            >
              {avatarUploading ? (
                <Loader2 className="h-5 w-5 animate-spin text-white" />
              ) : (
                <Camera className="h-5 w-5 text-white" />
              )}
            </button>
            {/* #321: Upload progress bar */}
            {avatarUploading && avatarUploadProgress !== null && (
              <div
                role="progressbar"
                aria-valuenow={avatarUploadProgress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t('profile.uploadProgress')}
                className="absolute -bottom-2 left-0 right-0 h-1 rounded-full bg-black/30 overflow-hidden"
              >
                <div
                  className="h-full bg-white transition-all duration-150"
                  style={{ width: `${avatarUploadProgress}%` }}
                />
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarUpload}
            />
          </div>

          {/* Name + Email */}
          <div className="flex-1 min-w-0">
            {/* Name field */}
            <div className="mb-3">
              <label htmlFor="settings-name" className="block text-xs font-medium text-[var(--color-text-tertiary)] mb-1">
                {t('profile.name')}
              </label>
              {isEditingName ? (
                <div className="flex gap-2">
                  <input
                    id="settings-name"
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={50}
                    autoFocus
                    className="flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-input-bg,var(--color-background))] px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none focus:border-[var(--color-border-strong)]"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveName();
                      if (e.key === 'Escape') {
                        setEditName(user.name);
                        setIsEditingName(false);
                      }
                    }}
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleSaveName}
                    isLoading={profileSaving}
                    disabled={profileSaving || !editName.trim()}
                  >
                    {t('profile.save')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditName(user.name);
                      setIsEditingName(false);
                    }}
                    disabled={profileSaving}
                  >
                    {t('profile.cancel')}
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                    {user.name}
                  </span>
                  <button
                    onClick={() => setIsEditingName(true)}
                    aria-label={t('profile.editName')}
                    className="rounded p-1 text-[var(--color-text-tertiary)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text-secondary)] transition-colors focus-visible:outline-none"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {/* Email (readonly) */}
            <div>
              <label className="block text-xs font-medium text-[var(--color-text-tertiary)] mb-1">
                {t('profile.email')}
              </label>
              <span className="text-sm text-[var(--color-text-secondary)]">{user.email}</span>
            </div>
          </div>
        </div>

        {/* Profile toast */}
        {profileMsg && (
          <div
            role={profileMsg.type === 'error' ? 'alert' : 'status'}
            aria-live={profileMsg.type === 'error' ? 'assertive' : 'polite'}
            className={cn(
              'flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm',
              profileMsg.type === 'success'
                ? 'border-success-200 bg-success-50 text-success-700 dark:border-success-800 dark:bg-success-950 dark:text-success-300'
                : 'border-error-200 bg-error-50 text-error-700 dark:border-error-800 dark:bg-error-950 dark:text-error-300',
            )}
          >
            {profileMsg.type === 'success'
              ? <CheckCircle2 className="h-4 w-4 shrink-0" />
              : <AlertCircle className="h-4 w-4 shrink-0" />}
            {profileMsg.text}
          </div>
        )}
      </section>

      {/* ── Password Change (only for local auth) ── */}
      {!isOAuthUser && (
        <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-6">
          <div className="flex items-center gap-3 mb-5">
            <Lock className="h-5 w-5 text-[var(--color-text-secondary)]" />
            <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
              {t('profile.password.title')}
            </h2>
          </div>

          <div className="space-y-4">
            {/* Current password */}
            <div>
              <label htmlFor="settings-current-pw" className="block text-sm font-medium text-[var(--color-text-secondary)] mb-1.5">
                {t('profile.password.current')}
              </label>
              <div className="relative">
                <input
                  id="settings-current-pw"
                  type={showCurrentPw ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={t('profile.password.currentPlaceholder')}
                  className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input-bg,var(--color-background))] px-3 py-2.5 pr-10 text-sm text-[var(--color-text-primary)] outline-none focus:border-[var(--color-border-strong)]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPw(!showCurrentPw)}
                  aria-label={showCurrentPw ? t('profile.password.hidePassword') : t('profile.password.showPassword')}
                  aria-pressed={showCurrentPw}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-secondary)] rounded focus-visible:outline-none"
                >
                  {showCurrentPw ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            {/* New password */}
            <div>
              <label htmlFor="settings-new-pw" className="block text-sm font-medium text-[var(--color-text-secondary)] mb-1.5">
                {t('profile.password.new')}
              </label>
              <div className="relative">
                <input
                  id="settings-new-pw"
                  type={showNewPw ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t('profile.password.newPlaceholder')}
                  className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input-bg,var(--color-background))] px-3 py-2.5 pr-10 text-sm text-[var(--color-text-primary)] outline-none focus:border-[var(--color-border-strong)]"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw(!showNewPw)}
                  aria-label={showNewPw ? t('profile.password.hidePassword', 'Hide password') : t('profile.password.showPassword', 'Show password')}
                  aria-pressed={showNewPw}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-secondary)] rounded focus-visible:outline-none"
                >
                  {showNewPw ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            {/* Confirm password */}
            <div>
              <label htmlFor="settings-confirm-pw" className="block text-sm font-medium text-[var(--color-text-secondary)] mb-1.5">
                {t('profile.password.confirm')}
              </label>
              <input
                id="settings-confirm-pw"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t('profile.password.confirmPlaceholder')}
                className={cn(
                  'w-full rounded-lg border bg-[var(--color-input-bg,var(--color-background))] px-3 py-2.5 text-sm text-[var(--color-text-primary)] outline-none',
                  confirmPassword && confirmPassword !== newPassword
                    ? 'border-error-400 focus:border-error-500'
                    : 'border-[var(--color-border)] focus:border-[var(--color-border-strong)]',
                )}
              />
              {confirmPassword && confirmPassword !== newPassword && (
                <p className="mt-1 text-xs text-error-500">{t('profile.password.mismatch')}</p>
              )}
            </div>
          </div>

          {/* Password toast */}
          {pwMsg && (
            <div
              role={pwMsg.type === 'error' ? 'alert' : 'status'}
              aria-live={pwMsg.type === 'error' ? 'assertive' : 'polite'}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm mt-4',
                pwMsg.type === 'success'
                  ? 'border-success-200 bg-success-50 text-success-700 dark:border-success-800 dark:bg-success-950 dark:text-success-300'
                  : 'border-error-200 bg-error-50 text-error-700 dark:border-error-800 dark:bg-error-950 dark:text-error-300',
              )}
            >
              {pwMsg.type === 'success'
                ? <CheckCircle2 className="h-4 w-4 shrink-0" />
                : <AlertCircle className="h-4 w-4 shrink-0" />}
              {pwMsg.text}
            </div>
          )}

          <div className="mt-5 flex justify-end">
            <Button
              variant="primary"
              onClick={handleChangePassword}
              isLoading={pwSaving}
              disabled={pwSaving || !currentPassword || !newPassword || !confirmPassword}
            >
              {t('profile.password.submit')}
            </Button>
          </div>

          {/* #307: Password change confirmation modal */}
          <Dialog open={pwConfirmOpen} onOpenChange={setPwConfirmOpen}>
            <DialogContent size="sm" showCloseButton={false} className="p-6">
                <div className="flex flex-col items-center text-center gap-3 mb-5">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-warning-100 dark:bg-warning-900">
                    <ShieldAlert className="h-6 w-6 text-warning-500" />
                  </div>
                  <DialogTitle className="text-base">
                    {t('profile.password.confirmModal.title', 'Change Password?')}
                  </DialogTitle>
                  <DialogDescription>
                    {t('profile.password.confirmModal.description', 'Are you sure you want to change your password? You will need to log in again on other devices.')}
                  </DialogDescription>
                </div>
                <div className="flex gap-3">
                  <Button variant="outline" className="flex-1" onClick={() => setPwConfirmOpen(false)}>
                    {t('profile.cancel', 'Cancel')}
                  </Button>
                  <Button variant="primary" className="flex-1" onClick={handleConfirmChangePassword}>
                    {t('profile.password.confirmModal.confirm', 'Yes, Change')}
                  </Button>
                </div>
            </DialogContent>
          </Dialog>
        </section>
      )}

      {/* #1021: 2FA Security section */}
      <TwoFactorSection />
    </div>
  );
}
