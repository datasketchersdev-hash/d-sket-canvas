import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { act } from 'react';
import userEvent from '@testing-library/user-event';

// useExportVM wrapper는 export/import/template 영역의 selector를 모두 호출하므로
// 본 mock은 wrapper가 의존하는 모든 export를 노출해야 함 (#1308 Phase-3 wrapper 도입 후).
vi.mock('@/store/exportStore', () => ({
  useExportStore: vi.fn((selector?: (s: any) => unknown) => {
    const state = {
      exportCanvas: vi.fn(),
      clearExport: vi.fn(),
      importFile: vi.fn(),
      clearImport: vi.fn(),
      fetchTemplates: vi.fn(),
      fetchCategories: vi.fn(),
      setTemplateQuery: vi.fn(),
      createTemplate: vi.fn(),
    };
    return typeof selector === 'function' ? selector(state) : state;
  }),
  useIsExporting: vi.fn(() => false),
  useExportProgress: vi.fn(() => 0),
  useLastExport: vi.fn(() => null),
  useExportError: vi.fn(() => null),
  useIsImporting: vi.fn(() => false),
  useImportProgress: vi.fn(() => 0),
  useLastImport: vi.fn(() => null),
  useImportError: vi.fn(() => null),
  useCanvasTemplates: vi.fn(() => []),
  useIsLoadingTemplates: vi.fn(() => false),
  useTemplateCategories: vi.fn(() => []),
  useTemplatePagination: vi.fn(() => ({ page: 1, totalPages: 1, total: 0 })),
}));

import { TemplateGallery } from '@/components/export/TemplateGallery';
import {
  useExportStore,
  useCanvasTemplates,
  useIsLoadingTemplates,
  useTemplateCategories,
  useTemplatePagination,
} from '@/store/exportStore';

const mockTemplates = [
  {
    id: 'template-1',
    name: 'Business Workflow',
    description: 'A workflow template for business processes',
    category: 'business',
    thumbnailUrl: 'https://example.com/thumb1.png',
    usageCount: 150,
    isPublic: true,
    isOfficial: false,
    tags: ['business', 'workflow'],
    createdAt: '2024-01-01T00:00:00Z',
  },
  {
    id: 'template-2',
    name: 'Education Mind Map',
    description: 'Mind map for educational content',
    category: 'education',
    thumbnailUrl: 'https://example.com/thumb2.png',
    usageCount: 80,
    isPublic: true,
    isOfficial: false,
    tags: ['education', 'mindmap'],
    createdAt: '2024-01-15T00:00:00Z',
  },
  {
    id: 'template-3',
    name: 'Project Planning',
    description: 'Template for project planning and tracking',
    category: 'development',
    thumbnailUrl: null,
    usageCount: 200,
    isPublic: true,
    isOfficial: true,
    tags: ['development', 'planning'],
    createdAt: '2024-02-01T00:00:00Z',
  },
  {
    id: 'template-4',
    name: 'UI Design System',
    description: 'Design system template',
    category: 'design',
    thumbnailUrl: null,
    usageCount: 50,
    isPublic: true,
    isOfficial: false,
    tags: ['design', 'ui'],
    createdAt: '2024-01-20T00:00:00Z',
  },
];

/**
 * TemplateGallery Component Tests (#89 고도화)
 *
 * Tests cover:
 * - 카테고리 필터 (비즈니스/교육/개발/디자인)
 * - 텍스트 검색 (이름/설명 필터 + debounce)
 * - 인기순/최신순 정렬 토글
 * - 템플릿 사용 횟수(usageCount) 표시
 */
describe('TemplateGallery', () => {
  const mockOnUseTemplate = vi.fn();
  const mockFetchTemplates = vi.fn().mockResolvedValue(undefined);
  const mockFetchCategories = vi.fn().mockResolvedValue(undefined);
  const mockSetTemplateQuery = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();

    // useExportVM wrapper는 useExportStore((s) => s.x) 형태 selector 호출 → selector-aware mock 필요.
    vi.mocked(useExportStore).mockImplementation(((selector?: (s: any) => unknown) => {
      const state = {
        exportCanvas: vi.fn(),
        clearExport: vi.fn(),
        importFile: vi.fn(),
        clearImport: vi.fn(),
        fetchTemplates: mockFetchTemplates,
        fetchCategories: mockFetchCategories,
        setTemplateQuery: mockSetTemplateQuery,
        createTemplate: vi.fn(),
      };
      return typeof selector === 'function' ? selector(state) : state;
    }) as any);
    vi.mocked(useCanvasTemplates).mockReturnValue(mockTemplates);
    vi.mocked(useIsLoadingTemplates).mockReturnValue(false);
    vi.mocked(useTemplateCategories).mockReturnValue(['business', 'education', 'development', 'design']);
    vi.mocked(useTemplatePagination).mockReturnValue({ page: 1, totalPages: 1, total: mockTemplates.length });

    mockOnUseTemplate.mockReset();
    mockFetchTemplates.mockReset().mockResolvedValue(undefined);
    mockFetchCategories.mockReset().mockResolvedValue(undefined);
    mockSetTemplateQuery.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  // =============================================================================
  // 기본 렌더링
  // =============================================================================
  describe('기본 렌더링', () => {
    it('Template Gallery 헤더를 렌더링한다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByText('Template Gallery')).toBeInTheDocument();
    });

    it('모든 템플릿 이름을 렌더링한다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByText('Business Workflow')).toBeInTheDocument();
      expect(screen.getByText('Education Mind Map')).toBeInTheDocument();
      expect(screen.getByText('Project Planning')).toBeInTheDocument();
      expect(screen.getByText('UI Design System')).toBeInTheDocument();
    });

    it('템플릿 설명을 렌더링한다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByText(/workflow template for business/i)).toBeInTheDocument();
    });

    it('빈 상태 메시지를 표시한다', () => {
      vi.mocked(useCanvasTemplates).mockReturnValue([]);
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByText(/no templates found/i)).toBeInTheDocument();
    });

    it('로딩 중 스피너를 표시한다', () => {
      vi.mocked(useIsLoadingTemplates).mockReturnValue(true);
      vi.mocked(useCanvasTemplates).mockReturnValue([]);
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument();
    });

    it('onCreateTemplate prop이 있으면 Create Template 버튼을 렌더링한다', () => {
      const mockCreate = vi.fn();
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} onCreateTemplate={mockCreate} />);
      expect(screen.getByRole('button', { name: /create template/i })).toBeInTheDocument();
    });

    it('마운트 시 fetchTemplates를 호출한다', async () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      // debounce flush
      await act(async () => { vi.runAllTimers(); });
      expect(mockFetchTemplates).toHaveBeenCalled();
    });
  });

  // =============================================================================
  // #89: 카테고리 필터 (비즈니스/교육/개발/디자인)
  // =============================================================================
  describe('#89 카테고리 필터', () => {
    it('4개 도메인 카테고리 탭을 렌더링한다 (전체 포함 5개)', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      const tablist = screen.getByRole('tablist', { name: /template categories/i });
      const tabs = tablist.querySelectorAll('[role="tab"]');
      expect(tabs).toHaveLength(5); // 전체 + 비즈니스 + 교육 + 개발 + 디자인
    });

    it('"전체" 탭이 있다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByRole('tab', { name: /전체/ })).toBeInTheDocument();
    });

    it('"비즈니스" 탭이 있다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByRole('tab', { name: /비즈니스/ })).toBeInTheDocument();
    });

    it('"교육" 탭이 있다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByRole('tab', { name: /교육/ })).toBeInTheDocument();
    });

    it('"개발" 탭이 있다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByRole('tab', { name: /개발/ })).toBeInTheDocument();
    });

    it('"디자인" 탭이 있다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByRole('tab', { name: /디자인/ })).toBeInTheDocument();
    });

    it('초기에는 "전체" 탭이 선택 상태이다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      const allTab = screen.getByRole('tab', { name: /전체/ });
      expect(allTab).toHaveAttribute('aria-selected', 'true');
    });

    it('비즈니스 탭 클릭 시 category=business로 fetchTemplates를 호출한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      await user.click(screen.getByRole('tab', { name: /비즈니스/ }));
      await act(async () => { vi.runAllTimers(); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'business' })
      );
    });

    it('교육 탭 클릭 시 category=education으로 fetchTemplates를 호출한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      await user.click(screen.getByRole('tab', { name: /교육/ }));
      await act(async () => { vi.runAllTimers(); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'education' })
      );
    });

    it('개발 탭 클릭 시 category=development로 fetchTemplates를 호출한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      await user.click(screen.getByRole('tab', { name: /개발/ }));
      await act(async () => { vi.runAllTimers(); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'development' })
      );
    });

    it('디자인 탭 클릭 시 category=design으로 fetchTemplates를 호출한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      await user.click(screen.getByRole('tab', { name: /디자인/ }));
      await act(async () => { vi.runAllTimers(); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'design' })
      );
    });

    it('전체 탭 클릭 시 category 파라미터 없이 fetchTemplates를 호출한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      // 먼저 비즈니스 선택
      await user.click(screen.getByRole('tab', { name: /비즈니스/ }));
      await act(async () => { vi.runAllTimers(); });
      mockFetchTemplates.mockClear();

      // 전체로 되돌리기
      await user.click(screen.getByRole('tab', { name: /전체/ }));
      await act(async () => { vi.runAllTimers(); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.not.objectContaining({ category: expect.anything() })
      );
    });

    it('카테고리 탭 클릭 시 선택된 탭의 aria-selected가 true로 변경된다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      const bizTab = screen.getByRole('tab', { name: /비즈니스/ });
      await user.click(bizTab);

      expect(bizTab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('tab', { name: /전체/ })).toHaveAttribute('aria-selected', 'false');
    });
  });

  // =============================================================================
  // #89: 텍스트 검색 (이름/설명 필터 + debounce)
  // =============================================================================
  describe('#89 텍스트 검색', () => {
    it('검색 입력창을 렌더링한다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByPlaceholderText(/search templates/i)).toBeInTheDocument();
    });

    it('검색어 입력 후 300ms debounce 뒤 fetchTemplates를 호출한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      const searchInput = screen.getByPlaceholderText(/search templates/i);
      await user.type(searchInput, 'Workflow');

      // debounce 전에는 search 파라미터로 호출되지 않아야 함
      expect(mockFetchTemplates).not.toHaveBeenCalledWith(
        expect.objectContaining({ search: 'Workflow' })
      );

      // 300ms 경과
      await act(async () => { vi.advanceTimersByTime(300); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'Workflow' })
      );
    });

    it('검색어 빠르게 입력 시 마지막 값으로만 한 번 fetchTemplates를 호출한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      const searchInput = screen.getByPlaceholderText(/search templates/i);
      await user.type(searchInput, 'abc');

      // 300ms 전 — 아직 debounce 대기 중
      await act(async () => { vi.advanceTimersByTime(100); });
      const callsBefore = mockFetchTemplates.mock.calls.filter(
        (args) => args[0]?.search
      ).length;

      await act(async () => { vi.advanceTimersByTime(300); });
      const callsAfter = mockFetchTemplates.mock.calls.filter(
        (args) => args[0]?.search === 'abc'
      ).length;

      expect(callsBefore).toBe(0);
      expect(callsAfter).toBeGreaterThanOrEqual(1);
    });

    it('검색창 옆 X 버튼으로 검색어를 지울 수 있다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      const searchInput = screen.getByPlaceholderText(/search templates/i);
      await user.type(searchInput, 'test');

      const clearButton = screen.getByRole('button', { name: /clear search/i });
      await user.click(clearButton);

      expect(searchInput).toHaveValue('');
    });

    it('검색어가 없을 때 X 버튼이 표시되지 않는다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.queryByRole('button', { name: /clear search/i })).not.toBeInTheDocument();
    });

    it('검색 결과 없을 때 "No templates found" 메시지를 표시한다', async () => {
      vi.mocked(useCanvasTemplates).mockReturnValue([]);
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByText(/no templates found/i)).toBeInTheDocument();
    });
  });

  // =============================================================================
  // #89: 인기순/최신순 정렬 토글
  // =============================================================================
  describe('#89 인기순/최신순 정렬 토글', () => {
    it('인기순 버튼을 렌더링한다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByRole('button', { name: /sort by popular/i })).toBeInTheDocument();
    });

    it('최신순 버튼을 렌더링한다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByRole('button', { name: /sort by latest/i })).toBeInTheDocument();
    });

    it('초기 정렬은 인기순(popular)이다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      const popularBtn = screen.getByRole('button', { name: /sort by popular/i });
      expect(popularBtn).toHaveAttribute('aria-pressed', 'true');
    });

    it('최신순 버튼 클릭 시 sortBy=latest로 fetchTemplates를 호출한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      await user.click(screen.getByRole('button', { name: /sort by latest/i }));
      await act(async () => { vi.runAllTimers(); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ sortBy: 'latest' })
      );
    });

    it('인기순 버튼 클릭 시 sortBy=popular로 fetchTemplates를 호출한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      // 최신순으로 전환 후
      await user.click(screen.getByRole('button', { name: /sort by latest/i }));
      await act(async () => { vi.runAllTimers(); });
      mockFetchTemplates.mockClear();

      // 인기순으로 되돌리기
      await user.click(screen.getByRole('button', { name: /sort by popular/i }));
      await act(async () => { vi.runAllTimers(); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ sortBy: 'popular' })
      );
    });

    it('최신순 선택 시 최신순 버튼의 aria-pressed가 true가 된다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      await user.click(screen.getByRole('button', { name: /sort by latest/i }));

      expect(screen.getByRole('button', { name: /sort by latest/i })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: /sort by popular/i })).toHaveAttribute('aria-pressed', 'false');
    });

    it('기본 쿼리에 sortBy=popular가 포함된다', async () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      await act(async () => { vi.runAllTimers(); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ sortBy: 'popular' })
      );
    });
  });

  // =============================================================================
  // #89: usageCount 표시
  // =============================================================================
  describe('#89 usageCount 표시', () => {
    it('그리드 카드에 사용 횟수를 표시한다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      // "150회 사용", "80회 사용", "200회 사용", "50회 사용"
      expect(screen.getByText(/150.*사용/)).toBeInTheDocument();
    });

    it('모든 카드에 data-testid="usage-count" 요소가 있다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      const usageCounts = screen.getAllByTestId('usage-count');
      expect(usageCounts).toHaveLength(mockTemplates.length);
    });

    it('usageCount를 한국어 단위("회 사용")로 표시한다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      const usageCounts = screen.getAllByTestId('usage-count');
      usageCounts.forEach((el) => {
        expect(el.textContent).toMatch(/회 사용/);
      });
    });

    it('리스트 뷰에서도 usageCount를 표시한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      // 리스트 뷰로 전환
      await user.click(screen.getByTitle('List view'));

      const usageCounts = screen.getAllByTestId('usage-count');
      expect(usageCounts).toHaveLength(mockTemplates.length);
    });

    it('usageCount가 큰 숫자(1000 이상)도 표시한다', () => {
      vi.mocked(useCanvasTemplates).mockReturnValue([
        { ...mockTemplates[0], usageCount: 1500 },
      ]);
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByText(/1,500.*사용|1500.*사용/)).toBeInTheDocument();
    });
  });

  // =============================================================================
  // 사용 버튼 동작
  // =============================================================================
  describe('사용 버튼 동작', () => {
    it('"사용" 버튼이 각 템플릿 카드에 렌더링된다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      const useButtons = screen.getAllByRole('button', { name: '사용' });
      expect(useButtons).toHaveLength(mockTemplates.length);
    });

    it('"사용" 버튼 클릭 시 onUseTemplate을 해당 템플릿으로 호출한다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      const useButtons = screen.getAllByRole('button', { name: '사용' });
      await user.click(useButtons[0]);

      expect(mockOnUseTemplate).toHaveBeenCalledWith(mockTemplates[0]);
    });
  });

  // =============================================================================
  // 페이지네이션
  // =============================================================================
  describe('페이지네이션', () => {
    it('단일 페이지에서는 페이지네이션을 표시하지 않는다', () => {
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.queryByRole('button', { name: /next/i })).not.toBeInTheDocument();
    });

    it('여러 페이지일 때 Previous/Next 버튼을 표시한다', () => {
      vi.mocked(useTemplatePagination).mockReturnValue({ page: 1, totalPages: 3, total: 36 });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /previous/i })).toBeInTheDocument();
    });

    it('Next 클릭 시 page+1로 fetchTemplates를 호출한다', async () => {
      vi.mocked(useTemplatePagination).mockReturnValue({ page: 1, totalPages: 3, total: 36 });
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      await user.click(screen.getByRole('button', { name: /next/i }));

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2 })
      );
    });

    it('첫 페이지에서는 Previous 버튼이 비활성화된다', () => {
      vi.mocked(useTemplatePagination).mockReturnValue({ page: 1, totalPages: 3, total: 36 });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);
      expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();
    });
  });

  // =============================================================================
  // 복합 필터 (카테고리 + 정렬 + 검색)
  // =============================================================================
  describe('복합 필터 동작', () => {
    it('카테고리 필터와 인기순이 함께 쿼리에 포함된다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      await user.click(screen.getByRole('tab', { name: /비즈니스/ }));
      await act(async () => { vi.runAllTimers(); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'business', sortBy: 'popular' })
      );
    });

    it('검색어와 최신순이 함께 쿼리에 포함된다', async () => {
      const user = userEvent.setup({ delay: null });
      render(<TemplateGallery onUseTemplate={mockOnUseTemplate} />);

      await user.click(screen.getByRole('button', { name: /sort by latest/i }));
      const searchInput = screen.getByPlaceholderText(/search templates/i);
      await user.type(searchInput, 'flow');
      await act(async () => { vi.advanceTimersByTime(300); });

      expect(mockFetchTemplates).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'flow', sortBy: 'latest' })
      );
    });
  });
});
