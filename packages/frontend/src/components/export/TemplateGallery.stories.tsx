import type { Meta, StoryObj } from '@storybook/react';
import { within, userEvent } from '@storybook/test';

import { TemplateGallery } from './TemplateGallery';
import type { CanvasTemplate } from '@/types/export';

const meta: Meta<typeof TemplateGallery> = {
  title: 'Components/Export/TemplateGallery',
  component: TemplateGallery,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'A gallery for browsing and selecting canvas templates. Supports filtering by category, search, and switching between grid/list views.',
      },
    },
  },
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div className="max-w-4xl mx-auto h-[600px] p-4 bg-[var(--color-surface)] rounded-lg border border-[var(--color-border)]">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    onUseTemplate: { action: 'use-template' },
    onCreateTemplate: { action: 'create-template' },
    className: { control: 'text' },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Default Grid View
// ============================================================================

export const Default: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
    onCreateTemplate: () => console.log('Create template'),
  },
};

// ============================================================================
// Grid View
// ============================================================================

export const GridView: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  parameters: {
    docs: {
      description: {
        story: 'Templates displayed in a card grid layout with thumbnails.',
      },
    },
  },
};

// ============================================================================
// List View
// ============================================================================

export const ListView: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  parameters: {
    docs: {
      description: {
        story: 'Templates displayed in a compact list layout.',
      },
    },
  },
};

// ============================================================================
// Category Filtering
// ============================================================================

export const FilteredByMindmap: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  parameters: {
    docs: {
      description: {
        story: 'Templates filtered to show only Mind Map category.',
      },
    },
  },
};

export const FilteredByFlowchart: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  parameters: {
    docs: {
      description: {
        story: 'Templates filtered to show only Flowchart category.',
      },
    },
  },
};

// ============================================================================
// Official vs Community
// ============================================================================

export const OfficialOnly: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  parameters: {
    docs: {
      description: {
        story: 'Showing only official templates with the verified badge.',
      },
    },
  },
};

export const CommunityOnly: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  parameters: {
    docs: {
      description: {
        story: 'Showing only community-created templates.',
      },
    },
  },
};

// ============================================================================
// Empty State
// ============================================================================

export const EmptyState: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  parameters: {
    docs: {
      description: {
        story: 'When no templates match the search or filter criteria.',
      },
    },
  },
};

// ============================================================================
// Loading State
// ============================================================================

export const Loading: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  parameters: {
    docs: {
      description: {
        story: 'Shows skeleton loaders while templates are being fetched.',
      },
    },
  },
};

// ============================================================================
// Search Results
// ============================================================================

export const SearchResults: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  parameters: {
    docs: {
      description: {
        story: 'Templates filtered by search query.',
      },
    },
  },
};

// ============================================================================
// With Create Button
// ============================================================================

export const WithCreateButton: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
    onCreateTemplate: () => console.log('Create template clicked'),
  },
  parameters: {
    docs: {
      description: {
        story: 'Shows the Create Template button for authorized users.',
      },
    },
  },
};

// ============================================================================
// Without Create Button
// ============================================================================

export const WithoutCreateButton: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
    // No onCreateTemplate
  },
  parameters: {
    docs: {
      description: {
        story:
          'Hides the Create Template button when the callback is not provided.',
      },
    },
  },
};

// ============================================================================
// Pagination
// ============================================================================

export const WithPagination: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  parameters: {
    docs: {
      description: {
        story: 'When there are many templates, pagination controls appear.',
      },
    },
  },
};

// ============================================================================
// Mobile View
// ============================================================================

export const MobileView: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-sm h-[500px] p-4 bg-[var(--color-surface)] rounded-lg border border-[var(--color-border)]">
        <Story />
      </div>
    ),
  ],
  parameters: {
    viewport: {
      defaultViewport: 'mobile',
    },
    docs: {
      description: {
        story:
          'The gallery adapts to smaller screens with a single column layout.',
      },
    },
  },
};

// ============================================================================
// Interaction Tests
// ============================================================================

export const ViewModeToggle: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Find and click list view button
    const listButton = canvas.queryByTitle('List view');
    if (listButton) {
      await userEvent.click(listButton);
    }

    // Find and click grid view button
    const gridButton = canvas.queryByTitle('Grid view');
    if (gridButton) {
      await userEvent.click(gridButton);
    }
  },
};

export const CategoryFiltering: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Click different category filters
    const allButton = canvas.queryByText('All');
    if (allButton) {
      await userEvent.click(allButton);
    }

    // Look for a category button
    const mindmapButton = canvas.queryByText('Mind Map');
    if (mindmapButton) {
      await userEvent.click(mindmapButton);
    }
  },
};

export const SearchInteraction: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Find search input and type
    const searchInput = canvas.queryByPlaceholderText(/search templates/i);
    if (searchInput) {
      await userEvent.type(searchInput, 'mind map');

      // Clear search
      await userEvent.clear(searchInput);
      await userEvent.type(searchInput, 'flowchart');
    }
  },
};

export const TemplateSelection: Story = {
  args: {
    onUseTemplate: (template: CanvasTemplate) =>
      console.log('Use template:', template),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Find and click a Use Template button
    const useButtons = canvas.queryAllByText(/use/i);
    const firstButton = useButtons[0];
    if (firstButton) {
      await userEvent.click(firstButton);
    }
  },
};

// ============================================================================
// All Categories Showcase
// ============================================================================

export const AllCategories: Story = {
  render: () => (
    <div className="space-y-6">
      <p className="text-sm text-[var(--color-text-secondary)]">
        Templates are organized into the following categories:
      </p>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { name: 'Diagram', icon: 'L' },
          { name: 'Flowchart', icon: 'W' },
          { name: 'Mind Map', icon: 'G' },
          { name: 'Architecture', icon: 'N' },
          { name: 'Wireframe', icon: 'F' },
          { name: 'Org Chart', icon: 'U' },
          { name: 'Timeline', icon: 'C' },
          { name: 'Other', icon: 'G' },
        ].map((category) => (
          <div
            key={category.name}
            className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-center"
          >
            <div className="w-12 h-12 mx-auto mb-2 rounded-full bg-[var(--color-hover)] flex items-center justify-center">
              <span className="text-lg">{category.icon}</span>
            </div>
            <p className="font-medium text-sm">{category.name}</p>
          </div>
        ))}
      </div>
      <TemplateGallery onUseTemplate={(t) => console.log(t)} />
    </div>
  ),
};
