import { DndContext, DragOverlay, pointerWithin } from '@dnd-kit/core';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { TemplatePickerModal } from '@/components/canvas/TemplatePickerModal';
import { CreateFolderDialog } from '@/components/sidebar/CreateFolderDialog';
import { PlanLimitModal } from '@/components/billing/PlanLimitModal';
import { WelcomeModal } from '@/components/onboarding';
import { useHomeVM } from '@/hooks/mvvm/useHomeVM';
import { BetaHomePanel } from '@/components/home/BetaHomePanel';

import {
  CanvasCard,
  HomeBreadcrumb,
  HomeCanvasSection,
  HomeEmptyState,
  HomeErrorPanel,
  HomeFolderSection,
  HomeLoadingSkeleton,
  HomeMobileFab,
  HomeSearchIndicator,
  HomeToolbar,
} from '@/components/home';

export default function Home() {
  const { t } = useTranslation('common');
  const homeHeading = useRef<HTMLHeadingElement>(null);
  const {
    workspaceId, folderId, searchQuery, page, sortBy, sortOrder, searchInput, setSearchInput,
    updateParams, navigateToFolder, handleSort, handlePageChange,
    breadcrumb, folders, canvases, totalPages, isLoading, canvasError, isEmpty, refetchCanvases,
    viewMode, setViewMode, planLimits, isAtCanvasLimit, planLimitOpen, setPlanLimitOpen, createCanvasMutation,
    handleCreateBlankCanvas, handleCanvasCreated, handleCreateCanvas, handleQuickStart,
    activeDrag, hadDrag, sensors, handleDragStart, handleDragEnd, handleDragCancel,
    createFolderOpen, setCreateFolderOpen, closeCreateFolderDialog,
    isTemplatePickerOpen, setIsTemplatePickerOpen, templateInitialCategory, showWelcome,
    onWelcomeDismissed, getDragName, snapTopLeftToCursor,
  } = useHomeVM();

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
      accessibility={{
        announcements: {
          onDragStart({ active }) {
            return `${getDragName(active.data.current)} picked up`;
          },
          onDragOver({ active, over }) {
            const name = getDragName(active.data.current);
            if (over) return `${name} over ${getDragName(over.data.current)}`;
            return `${name} is no longer over a drop zone`;
          },
          onDragEnd({ active, over }) {
            const name = getDragName(active.data.current);
            if (over) return `${name} dropped on ${getDragName(over.data.current)}`;
            return `${name} dropped`;
          },
          onDragCancel({ active }) {
            return `Dragging ${getDragName(active.data.current)} cancelled`;
          },
        },
      }}
    >
      <div className="relative p-4 sm:p-6 lg:p-8">
        <h1 ref={homeHeading} tabIndex={-1} className="sr-only">{t('nav.home')}</h1>
        <HomeToolbar
          searchInput={searchInput}
          onSearchChange={setSearchInput}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={handleSort}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          showFolderAction={!!workspaceId}
          onCreateFolder={() => setCreateFolderOpen(true)}
          onCreateCanvas={handleCreateCanvas}
          isCreating={createCanvasMutation.isPending}
          isAtLimit={isAtCanvasLimit}
        />

        {!searchQuery && !folderId && (
          <BetaHomePanel
            allowSurveyAutoOpen={!isLoading && !(showWelcome && isEmpty) && !createFolderOpen && !isTemplatePickerOpen && !planLimitOpen}
            homeFocusRef={homeHeading}
          />
        )}

        {!searchQuery && (
          <div className="mb-4">
            <HomeBreadcrumb items={breadcrumb} onNavigate={navigateToFolder} />
          </div>
        )}

        {searchQuery && (
          <HomeSearchIndicator
            searchQuery={searchQuery}
            onClear={() => {
              setSearchInput('');
              updateParams({ search: null, page: '1' });
            }}
          />
        )}

        {isLoading && <HomeLoadingSkeleton viewMode={viewMode} />}

        {canvasError && !isLoading && (
          <HomeErrorPanel onRetry={() => refetchCanvases()} />
        )}

        {!isLoading && !canvasError && (
          <>
            <HomeFolderSection
              folders={folders}
              viewMode={viewMode}
              onFolderClick={navigateToFolder}
            />

            <HomeCanvasSection
              canvases={canvases}
              viewMode={viewMode}
              hadDrag={hadDrag}
              hasFolders={folders.length > 0}
              page={page}
              totalPages={totalPages}
              onPageChange={handlePageChange}
            />

            {isEmpty && (
              <div className="py-6">
                <HomeEmptyState
                  searchQuery={searchQuery}
                  folderId={folderId}
                  isCreating={createCanvasMutation.isPending}
                  workspaceId={workspaceId}
                  onCreateBlank={handleCreateBlankCanvas}
                  onCreateCanvas={handleCreateCanvas}
                  onQuickStart={handleQuickStart}
                  onCreateFolder={() => setCreateFolderOpen(true)}
                />
              </div>
            )}
          </>
        )}

        <TemplatePickerModal
          isOpen={isTemplatePickerOpen}
          onClose={() => setIsTemplatePickerOpen(false)}
          onCreateBlank={handleCreateBlankCanvas}
          onCreated={handleCanvasCreated}
          folderId={folderId}
          initialCategory={templateInitialCategory}
        />

        {workspaceId && (
          <CreateFolderDialog
            isOpen={createFolderOpen}
            onClose={closeCreateFolderDialog}
            workspaceId={workspaceId}
            parentId={folderId}
          />
        )}
      </div>

      <HomeMobileFab
        onClick={handleCreateCanvas}
        disabled={createCanvasMutation.isPending || isAtCanvasLimit}
        isPending={createCanvasMutation.isPending}
      />

      <DragOverlay dropAnimation={null} modifiers={[snapTopLeftToCursor]}>
        {activeDrag ? (() => {
          const dragCanvas = canvases.find((c) => c.id === activeDrag.canvasId);
          return dragCanvas ? (
            <div className="opacity-90 shadow-2xl pointer-events-none">
              <CanvasCard canvas={dragCanvas} viewMode={viewMode} isOverlay />
            </div>
          ) : null;
        })() : null}
      </DragOverlay>

      {showWelcome && isEmpty && (
        <WelcomeModal
          onDismiss={onWelcomeDismissed}
          onOpenTemplate={() => {
            onWelcomeDismissed();
            setIsTemplatePickerOpen(true);
          }}
          onCreateBlank={() => {
            onWelcomeDismissed();
            handleCreateBlankCanvas();
          }}
        />
      )}

      <PlanLimitModal
        isOpen={planLimitOpen}
        onClose={() => setPlanLimitOpen(false)}
        limitType="canvas"
        limit={planLimits.maxCanvases !== -1 ? planLimits.maxCanvases : undefined}
      />
    </DndContext>
  );
}
