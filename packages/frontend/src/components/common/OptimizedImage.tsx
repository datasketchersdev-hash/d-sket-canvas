/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * OptimizedImage Component
 * Sprint 10: Image optimization with lazy loading, blur placeholder, and WebP support
 */

import { useState, useRef, useEffect, useCallback, memo } from 'react';
import { cn } from '@/lib/utils';

interface OptimizedImageProps {
  /** Source URL of the image */
  src: string;
  /** Alt text for accessibility */
  alt: string;
  /** Optional width */
  width?: number | string;
  /** Optional height */
  height?: number | string;
  /** Optional class name */
  className?: string;
  /** Optional container class name */
  containerClassName?: string;
  /** Placeholder blur data URL or color */
  placeholder?: string;
  /** Priority loading (disables lazy loading) */
  priority?: boolean;
  /** Object fit mode */
  objectFit?: 'contain' | 'cover' | 'fill' | 'none' | 'scale-down';
  /** Callback when image loads */
  onLoad?: () => void;
  /** Callback when image fails to load */
  onError?: () => void;
  /** Responsive srcset for different screen sizes */
  srcSet?: string;
  /** Sizes attribute for responsive images */
  sizes?: string;
  /** Enable WebP format if supported */
  webp?: boolean;
  /** Base URL for WebP conversion (if different from src) */
  webpSrc?: string;
}

/**
 * Check if browser supports WebP
 */
const supportsWebP = (() => {
  if (typeof window === 'undefined') return false;

  const canvas = document.createElement('canvas');
  if (canvas.getContext && canvas.getContext('2d')) {
    return canvas.toDataURL('image/webp').indexOf('data:image/webp') === 0;
  }
  return false;
})();

/**
 * Default blur placeholder - a light gray blur
 */
const DEFAULT_PLACEHOLDER =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSIjZTVlN2ViIi8+PC9zdmc+';

/**
 * OptimizedImage - Lazy loading image with blur placeholder and WebP support
 */
function OptimizedImageComponent({
  src,
  alt,
  width,
  height,
  className,
  containerClassName,
  placeholder = DEFAULT_PLACEHOLDER,
  priority = false,
  objectFit = 'cover',
  onLoad,
  onError,
  srcSet,
  sizes,
  webp = true,
  webpSrc,
}: OptimizedImageProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [isInView, setIsInView] = useState(priority);
  const [hasError, setHasError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Determine the actual source to use
  let actualSrc = src;
  if (webp && supportsWebP && webpSrc) {
    actualSrc = webpSrc;
  } else if (webp && supportsWebP && src.includes('?')) {
    // Auto-convert to WebP if the URL supports it (e.g., image CDN)
    actualSrc = `${src}&format=webp`;
  }

  // Intersection Observer for lazy loading
  useEffect(() => {
    if (priority || isInView) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsInView(true);
            observer.disconnect();
          }
        });
      },
      {
        rootMargin: '50px 0px', // Start loading 50px before entering viewport
        threshold: 0.01,
      }
    );

    if (containerRef.current) {
      observer.observe(containerRef.current);
    }

    return () => observer.disconnect();
  }, [priority, isInView]);

  // Handle image load
  const handleLoad = useCallback(() => {
    setIsLoaded(true);
    setHasError(false);
    onLoad?.();
  }, [onLoad]);

  // Handle image error
  const handleError = useCallback(() => {
    setHasError(true);
    setIsLoaded(true);
    onError?.();
  }, [onError]);

  const containerStyles = cn('relative overflow-hidden', containerClassName);
  const imageStyles = cn(
    'transition-opacity duration-300',
    isLoaded ? 'opacity-100' : 'opacity-0',
    className
  );
  const placeholderStyles = cn(
    'absolute inset-0 transition-opacity duration-300',
    isLoaded ? 'opacity-0' : 'opacity-100'
  );
  const objectFitStyle = {
    objectFit,
    width: width ?? '100%',
    height: height ?? '100%',
  } as const;

  return (
    <div
      ref={containerRef}
      className={containerStyles}
      style={{
        width: width ?? 'auto',
        height: height ?? 'auto',
      }}
    >
      {/* Blur placeholder */}
      {!hasError && (
        <div
          className={placeholderStyles}
          style={{
            backgroundImage: `url(${placeholder})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: 'blur(20px)',
            transform: 'scale(1.1)',
          }}
        />
      )}

      {/* Actual image */}
      {isInView && !hasError && (
        <img
          ref={imgRef}
          src={actualSrc}
          alt={alt}
          className={imageStyles}
          style={objectFitStyle}
          onLoad={handleLoad}
          onError={handleError}
          srcSet={srcSet}
          sizes={sizes}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
        />
      )}

      {/* Error fallback */}
      {hasError && (
        <div className="flex h-full w-full items-center justify-center bg-[var(--color-surface)] text-[var(--color-text-tertiary)]">
          <svg
            className="h-8 w-8"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
        </div>
      )}
    </div>
  );
}

/**
 * Memoized OptimizedImage component
 */
export const OptimizedImage = memo(OptimizedImageComponent);

export default OptimizedImage;

/**
 * Generate responsive srcset for common breakpoints
 */
export function generateSrcSet(
  baseUrl: string,
  widths: number[] = [320, 640, 960, 1280, 1920]
): string {
  return widths
    .map((w) => {
      const separator = baseUrl.includes('?') ? '&' : '?';
      return `${baseUrl}${separator}w=${w} ${w}w`;
    })
    .join(', ');
}

/**
 * Generate sizes attribute for common layouts
 */
export function generateSizes(layout: 'full' | 'half' | 'third' | 'quarter'): string {
  const sizeMap = {
    full: '100vw',
    half: '(max-width: 768px) 100vw, 50vw',
    third: '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw',
    quarter: '(max-width: 768px) 50vw, (max-width: 1200px) 33vw, 25vw',
  };
  return sizeMap[layout];
}
