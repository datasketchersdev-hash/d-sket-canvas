import type { Meta, StoryObj } from '@storybook/react';
import { within, userEvent } from '@storybook/test';

import { ExportDialog } from './ExportDialog';

const meta: Meta<typeof ExportDialog> = {
  title: 'Components/Export/ExportDialog',
  component: ExportDialog,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A modal dialog for exporting canvases to various formats (JSON, PNG, SVG, PDF). Includes format-specific options and progress indicator.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    canvasId: { control: 'text' },
    canvasName: { control: 'text' },
    isOpen: { control: 'boolean' },
    onClose: { action: 'close' },
    onExportComplete: { action: 'export-complete' },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Default State (JSON)
// ============================================================================

export const Default: Story = {
  args: {
    canvasId: 'canvas-1',
    canvasName: 'Project Overview',
    isOpen: true,
    onClose: () => console.log('Close'),
    onExportComplete: (url: string, filename: string) =>
      console.log('Export complete:', url, filename),
  },
};

// ============================================================================
// Format Selection
// ============================================================================

export const JSONFormat: Story = {
  args: {
    ...Default.args,
    canvasName: 'JSON Export',
  },
  parameters: {
    docs: {
      description: {
        story: 'JSON export includes options for metadata and pretty printing.',
      },
    },
  },
};

export const PNGFormat: Story = {
  args: {
    ...Default.args,
    canvasName: 'PNG Export',
  },
  parameters: {
    docs: {
      description: {
        story: 'PNG export allows setting dimensions, scale, and transparency.',
      },
    },
  },
  play: async () => {
    const dialog = within(document.body);
    await dialog.findByText('Export Canvas');

    // Click PNG tab
    const pngTab = await dialog.findByRole('tab', { name: /png/i });
    await userEvent.click(pngTab);
  },
};

export const SVGFormat: Story = {
  args: {
    ...Default.args,
    canvasName: 'SVG Export',
  },
  parameters: {
    docs: {
      description: {
        story: 'SVG export allows including styles and minifying output.',
      },
    },
  },
  play: async () => {
    const dialog = within(document.body);
    await dialog.findByText('Export Canvas');

    // Click SVG tab
    const svgTab = await dialog.findByRole('tab', { name: /svg/i });
    await userEvent.click(svgTab);
  },
};

export const PDFFormat: Story = {
  args: {
    ...Default.args,
    canvasName: 'PDF Export',
  },
  parameters: {
    docs: {
      description: {
        story: 'PDF export allows setting page size, orientation, and margins.',
      },
    },
  },
  play: async () => {
    const dialog = within(document.body);
    await dialog.findByText('Export Canvas');

    // Click PDF tab
    const pdfTab = await dialog.findByRole('tab', { name: /pdf/i });
    await userEvent.click(pdfTab);
  },
};

// ============================================================================
// Options Configuration
// ============================================================================

export const HighResolution: Story = {
  args: {
    ...Default.args,
    canvasName: 'High Resolution Export',
  },
  parameters: {
    docs: {
      description: {
        story: 'PNG export with 4x scale for high resolution output.',
      },
    },
  },
  play: async () => {
    const dialog = within(document.body);
    await dialog.findByText('Export Canvas');

    // Click PNG tab
    const pngTab = await dialog.findByRole('tab', { name: /png/i });
    await userEvent.click(pngTab);
  },
};

export const TransparentBackground: Story = {
  args: {
    ...Default.args,
    canvasName: 'Transparent PNG',
  },
  parameters: {
    docs: {
      description: {
        story: 'PNG export with transparent background enabled.',
      },
    },
  },
};

export const LandscapePDF: Story = {
  args: {
    ...Default.args,
    canvasName: 'Landscape PDF',
  },
  parameters: {
    docs: {
      description: {
        story: 'PDF export in landscape orientation.',
      },
    },
  },
};

// ============================================================================
// Export Progress
// ============================================================================

export const Exporting: Story = {
  args: {
    ...Default.args,
    canvasName: 'Exporting...',
  },
  parameters: {
    docs: {
      description: {
        story: 'Shows a progress bar during export.',
      },
    },
  },
};

export const ExportComplete: Story = {
  args: {
    ...Default.args,
    canvasName: 'Export Complete',
  },
  parameters: {
    docs: {
      description: {
        story: 'Shows a success message when export is complete.',
      },
    },
  },
};

// ============================================================================
// Closed State
// ============================================================================

export const Closed: Story = {
  args: {
    canvasId: 'canvas-1',
    canvasName: 'Closed Dialog',
    isOpen: false,
    onClose: () => console.log('Close'),
  },
};

// ============================================================================
// Mobile View
// ============================================================================

export const MobileView: Story = {
  args: {
    ...Default.args,
  },
  parameters: {
    viewport: {
      defaultViewport: 'mobile',
    },
    docs: {
      description: {
        story: 'The export dialog adapts to mobile screens.',
      },
    },
  },
};

// ============================================================================
// Long Canvas Name
// ============================================================================

export const LongCanvasName: Story = {
  args: {
    canvasId: 'canvas-1',
    canvasName:
      'This is a very long canvas name that demonstrates how the dialog handles text overflow',
    isOpen: true,
    onClose: () => console.log('Close'),
  },
};

// ============================================================================
// Interaction Tests
// ============================================================================

export const FormatSwitching: Story = {
  args: {
    ...Default.args,
    canvasName: 'Format Switch Test',
  },
  play: async () => {
    const dialog = within(document.body);
    await dialog.findByText('Export Canvas');

    // Test all format tabs
    const formats = ['json', 'png', 'svg', 'pdf'];
    for (const format of formats) {
      const tab = await dialog.findByRole('tab', {
        name: new RegExp(format, 'i'),
      });
      await userEvent.click(tab);
    }
  },
};

export const OptionToggling: Story = {
  args: {
    ...Default.args,
    canvasName: 'Option Toggle Test',
  },
  play: async () => {
    const dialog = within(document.body);
    await dialog.findByText('Export Canvas');

    // Toggle pretty print switch
    const switches = await dialog.findAllByRole('switch');
    const firstSwitch = switches[0];
    if (firstSwitch) {
      await userEvent.click(firstSwitch);
      await userEvent.click(firstSwitch); // Toggle back
    }
  },
};

export const NumberInputs: Story = {
  args: {
    ...Default.args,
    canvasName: 'Number Input Test',
  },
  play: async () => {
    const dialog = within(document.body);
    await dialog.findByText('Export Canvas');

    // Click PNG tab to see number inputs
    const pngTab = await dialog.findByRole('tab', { name: /png/i });
    await userEvent.click(pngTab);

    // Find and modify width input
    const widthInputs = await dialog.findAllByRole('spinbutton');
    const widthInput = widthInputs[0];
    if (widthInput) {
      await userEvent.clear(widthInput);
      await userEvent.type(widthInput, '1920');
    }
  },
};

// ============================================================================
// All Formats Demo
// ============================================================================

export const AllFormatsShowcase: Story = {
  render: () => (
    <div className="space-y-4">
      <p className="text-sm text-[var(--color-text-secondary)]">
        The Export Dialog supports 4 formats: JSON, PNG, SVG, and PDF. Each
        format has its own configuration options.
      </p>
      <div className="grid grid-cols-2 gap-4">
        <div className="p-4 rounded-lg border border-[var(--color-border)]">
          <h3 className="font-medium mb-2">JSON</h3>
          <ul className="text-sm text-[var(--color-text-tertiary)]">
            <li>Include metadata</li>
            <li>Pretty print</li>
          </ul>
        </div>
        <div className="p-4 rounded-lg border border-[var(--color-border)]">
          <h3 className="font-medium mb-2">PNG</h3>
          <ul className="text-sm text-[var(--color-text-tertiary)]">
            <li>Width/Height</li>
            <li>Scale (1x-4x)</li>
            <li>Transparency</li>
          </ul>
        </div>
        <div className="p-4 rounded-lg border border-[var(--color-border)]">
          <h3 className="font-medium mb-2">SVG</h3>
          <ul className="text-sm text-[var(--color-text-tertiary)]">
            <li>Include styles</li>
            <li>Minify output</li>
          </ul>
        </div>
        <div className="p-4 rounded-lg border border-[var(--color-border)]">
          <h3 className="font-medium mb-2">PDF</h3>
          <ul className="text-sm text-[var(--color-text-tertiary)]">
            <li>Page size</li>
            <li>Orientation</li>
            <li>Margins</li>
          </ul>
        </div>
      </div>
      <ExportDialog
        canvasId="demo"
        canvasName="Demo Canvas"
        isOpen={true}
        onClose={() => {}}
      />
    </div>
  ),
};
