/**
 * Kakao SDK lazy loader & share utility (#133)
 *
 * Loads the Kakao JS SDK on first use and shares a URL via KakaoTalk.
 * Requires VITE_KAKAO_APP_KEY to be set; falls back to Web Share API
 * or clipboard copy when the key is absent.
 */

declare global {
  interface Window {
    Kakao?: {
      init: (key: string) => void;
      isInitialized: () => boolean;
      Share: {
        sendDefault: (options: KakaoFeedTemplate) => void;
      };
    };
  }
}

interface KakaoFeedTemplate {
  objectType: 'feed';
  content: {
    title: string;
    description: string;
    imageUrl: string;
    link: { mobileWebUrl: string; webUrl: string };
  };
  buttons: Array<{
    title: string;
    link: { mobileWebUrl: string; webUrl: string };
  }>;
}

let sdkLoading: Promise<void> | null = null;

function loadKakaoSdk(): Promise<void> {
  if (sdkLoading) return sdkLoading;
  sdkLoading = new Promise<void>((resolve, reject) => {
    if (window.Kakao) { resolve(); return; }
    const script = document.createElement('script');
    script.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js';
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve();
    script.onerror = () => {
      sdkLoading = null;
      reject(new Error('Kakao SDK load failed'));
    };
    document.head.appendChild(script);
  });
  return sdkLoading;
}

/**
 * Share a canvas URL via KakaoTalk.
 * Falls back to Web Share API → clipboard when VITE_KAKAO_APP_KEY is absent.
 */
export async function shareViaKakao(
  url: string,
  title: string,
  description: string,
): Promise<void> {
  const appKey = import.meta.env.VITE_KAKAO_APP_KEY as string | undefined;

  if (!appKey) {
    // Graceful fallback: Web Share API or clipboard
    if (navigator.share) {
      await navigator.share({ title, text: description, url });
    } else {
      await navigator.clipboard.writeText(url);
    }
    return;
  }

  await loadKakaoSdk();

  if (!window.Kakao!.isInitialized()) {
    window.Kakao!.init(appKey);
  }

  window.Kakao!.Share.sendDefault({
    objectType: 'feed',
    content: {
      title,
      description,
      imageUrl: `${window.location.origin}/og-image-v2.jpg`,
      link: { mobileWebUrl: url, webUrl: url },
    },
    buttons: [
      {
        title: '캔버스 보기',
        link: { mobileWebUrl: url, webUrl: url },
      },
    ],
  });
}
