import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  HomeSkeleton,
  EditorSkeleton,
  AuthSkeleton,
  SettingsSkeleton,
  GenericPageSkeleton,
} from '../PageSkeletons';

describe('PageSkeletons', () => {
  describe('HomeSkeleton', () => {
    it('renders with correct testid and aria attributes', () => {
      render(<HomeSkeleton />);
      const el = screen.getByTestId('home-skeleton');
      expect(el).toBeInTheDocument();
      expect(el).toHaveAttribute('aria-busy', 'true');
      expect(el).toHaveAttribute('aria-label', '대시보드 로딩 중');
    });
  });

  describe('EditorSkeleton', () => {
    it('renders with correct testid and aria attributes', () => {
      render(<EditorSkeleton />);
      const el = screen.getByTestId('editor-skeleton');
      expect(el).toBeInTheDocument();
      expect(el).toHaveAttribute('aria-busy', 'true');
      expect(el).toHaveAttribute('aria-label', '캔버스 로딩 중');
    });

    it('renders loading text', () => {
      render(<EditorSkeleton />);
      expect(screen.getByText(/불러오는 중/)).toBeInTheDocument();
    });
  });

  describe('AuthSkeleton', () => {
    it('renders with correct testid and aria attributes', () => {
      render(<AuthSkeleton />);
      const el = screen.getByTestId('auth-skeleton');
      expect(el).toBeInTheDocument();
      expect(el).toHaveAttribute('aria-busy', 'true');
    });
  });

  describe('SettingsSkeleton', () => {
    it('renders with correct testid and aria attributes', () => {
      render(<SettingsSkeleton />);
      const el = screen.getByTestId('settings-skeleton');
      expect(el).toBeInTheDocument();
      expect(el).toHaveAttribute('aria-busy', 'true');
    });
  });

  describe('GenericPageSkeleton', () => {
    it('renders with correct testid and aria attributes', () => {
      render(<GenericPageSkeleton />);
      const el = screen.getByTestId('generic-page-skeleton');
      expect(el).toBeInTheDocument();
      expect(el).toHaveAttribute('aria-busy', 'true');
    });
  });
});
