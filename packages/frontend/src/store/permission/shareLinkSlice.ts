/**
 * Share Link 슬라이스 — 공유 링크 CRUD 및 초대 수락/거절
 */

import { permissionApi } from '@/lib/api/permission';
import { trackShareCreate } from '@/lib/analytics';
import type {
  ShareLink,
  CreateShareLinkDto,
  UpdateShareLinkDto,
} from '@/types/permission';
import type { ShareLinkActions, SliceSet, SliceGet } from './types';

/**
 * #345: Request generation counter for stale-response guard on invitation fetches.
 */
export let _shareLinkRequestGen = 0;

export function createShareLinkSlice(set: SliceSet, _get: SliceGet): ShareLinkActions {
  return {
    // ============================================
    // Share Link Actions
    // ============================================

    fetchShareLinks: async (canvasId: string) => {
      set(
        { shareLinksLoading: true, shareLinksError: null },
        false,
        'fetchShareLinks/pending'
      );

      try {
        const response = await permissionApi.getShareLinks(canvasId);
        set(
          { shareLinks: response.links, shareLinksLoading: false },
          false,
          'fetchShareLinks/fulfilled'
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to fetch share links';
        set(
          { shareLinksLoading: false, shareLinksError: message },
          false,
          'fetchShareLinks/rejected'
        );
      }
    },

    createShareLink: async (canvasId: string, data: CreateShareLinkDto): Promise<ShareLink> => {
      try {
        const response = await permissionApi.createShareLink(canvasId, data);
        set(
          (state) => ({
            shareLinks: [...state.shareLinks, response.link],
          }),
          false,
          'createShareLink/fulfilled'
        );
        trackShareCreate(data.role);
        return response.link;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to create share link';
        set({ shareLinksError: message }, false, 'createShareLink/rejected');
        throw error;
      }
    },

    updateShareLink: async (
      canvasId: string,
      linkId: string,
      data: UpdateShareLinkDto
    ): Promise<ShareLink> => {
      try {
        const response = await permissionApi.updateShareLink(canvasId, linkId, data);
        set(
          (state) => ({
            shareLinks: state.shareLinks.map((l) =>
              l.id === linkId ? response.link : l
            ),
          }),
          false,
          'updateShareLink/fulfilled'
        );
        return response.link;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to update share link';
        set({ shareLinksError: message }, false, 'updateShareLink/rejected');
        throw error;
      }
    },

    deleteShareLink: async (canvasId: string, linkId: string) => {
      try {
        await permissionApi.deleteShareLink(canvasId, linkId);
        set(
          (state) => ({
            shareLinks: state.shareLinks.filter((l) => l.id !== linkId),
          }),
          false,
          'deleteShareLink/fulfilled'
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to delete share link';
        set({ shareLinksError: message }, false, 'deleteShareLink/rejected');
        throw error;
      }
    },

    // ============================================
    // Invitation Actions
    // ============================================

    fetchPendingInvitations: async () => {
      const gen = ++_shareLinkRequestGen;
      set(
        { invitationsLoading: true, invitationsError: null },
        false,
        'fetchPendingInvitations/pending'
      );

      try {
        const response = await permissionApi.getPendingInvitations();
        if (gen !== _shareLinkRequestGen) return;
        set(
          { pendingInvitations: response.invitations, invitationsLoading: false },
          false,
          'fetchPendingInvitations/fulfilled'
        );
      } catch (error) {
        if (gen !== _shareLinkRequestGen) return;
        const message =
          error instanceof Error ? error.message : 'Failed to fetch pending invitations';
        set(
          { invitationsLoading: false, invitationsError: message },
          false,
          'fetchPendingInvitations/rejected'
        );
      }
    },

    acceptInvitation: async (token: string) => {
      try {
        await permissionApi.acceptInvitation(token);
        set(
          (state) => ({
            pendingInvitations: state.pendingInvitations.filter((i) => i.token !== token),
          }),
          false,
          'acceptInvitation/fulfilled'
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to accept invitation';
        set({ invitationsError: message }, false, 'acceptInvitation/rejected');
        throw error;
      }
    },

    declineInvitation: async (token: string) => {
      try {
        await permissionApi.declineInvitation(token);
        set(
          (state) => ({
            pendingInvitations: state.pendingInvitations.filter((i) => i.token !== token),
          }),
          false,
          'declineInvitation/fulfilled'
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to decline invitation';
        set({ invitationsError: message }, false, 'declineInvitation/rejected');
        throw error;
      }
    },
  };
}
