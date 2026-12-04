/**
 * 네이티브 앱(iOS WebView 래퍼) 다리.
 *
 * iOS 앱은 WebView라 웹 푸시(브라우저 알림)를 받지 못합니다. 그래서 iOS 앱은
 * 켜질 때 `window.__MKCHURCH_NATIVE__ = { platform:'ios', notify:true }` 를 심어 주고,
 * 웹은 이 플래그를 보면 알림을 '네이티브 로컬 알림'으로 처리합니다.
 *
 * - 웹 → 앱: `window.ReactNativeWebView.postMessage(JSON)` 로 스케줄/요청 전달
 * - 앱 → 웹: 앱이 `window.__mkNative(결과객체)` 를 호출해 권한·성공 여부 회신
 */

export type NativeInfo = { platform: string; notify: boolean };

type Win = typeof window & {
  __MKCHURCH_NATIVE__?: NativeInfo;
  __mkNative?: (payload: unknown) => void;
  ReactNativeWebView?: { postMessage: (data: string) => void };
};

/** 네이티브 앱 안에서 실행 중이면 그 정보를, 아니면 null. */
export function getNative(): NativeInfo | null {
  if (typeof window === 'undefined') return null;
  const n = (window as Win).__MKCHURCH_NATIVE__;
  return n && typeof n === 'object' ? n : null;
}

/** 네이티브 로컬 알림을 쓸 수 있는 환경인지(= iOS 앱 등). */
export function isNativeNotify(): boolean {
  const n = getNative();
  return !!(n && n.notify);
}

/**
 * 안드로이드 설치형 앱(Google Play의 TWA) 또는 홈 화면에 추가한 PWA에서
 * 실행 중인지. (일반 브라우저 탭과 구분해 알림 권한 안내 문구를 다르게 보여 줍니다.)
 */
export function isAndroidApp(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (!/Android/i.test(ua)) return false;
  // TWA(앱)는 referrer 가 android-app:// 로 시작하고, 홈 화면 추가 PWA는 standalone 표시.
  const twaReferrer = typeof document !== 'undefined' && (document.referrer || '').startsWith('android-app://');
  let standalone = false;
  try {
    standalone =
      typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  } catch {
    /* 무시 */
  }
  return twaReferrer || standalone;
}

/** 앱으로 메시지를 보냅니다. 성공하면 true. */
export function postToNative(msg: unknown): boolean {
  if (typeof window === 'undefined') return false;
  const rnw = (window as Win).ReactNativeWebView;
  if (rnw && typeof rnw.postMessage === 'function') {
    rnw.postMessage(JSON.stringify(msg));
    return true;
  }
  return false;
}

// 앱의 회신(__mkNative)을 기다리는 대기자들.
let waiters: ((m: NativeResult) => void)[] = [];

export interface NativeResult {
  type?: string;
  ok?: boolean;
  permission?: string;
  error?: string;
  timeout?: boolean;
}

function ensureCallback(): void {
  if (typeof window === 'undefined') return;
  const w = window as Win;
  if (w.__mkNative) return;
  w.__mkNative = (payload: unknown) => {
    let m: NativeResult;
    if (typeof payload === 'string') {
      try {
        m = JSON.parse(payload) as NativeResult;
      } catch {
        m = { ok: false, error: 'parse' };
      }
    } else {
      m = (payload as NativeResult) ?? { ok: false };
    }
    const ws = waiters;
    waiters = [];
    ws.forEach((fn) => fn(m));
  };
}

/**
 * 앱에 요청을 보내고 회신(__mkNative)을 기다립니다.
 * 회신이 없으면 timeoutMs 뒤 timeout 결과로 돌려줍니다.
 */
export function nativeRequest(msg: unknown, timeoutMs = 8000): Promise<NativeResult> {
  ensureCallback();
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ ok: false, timeout: true }), timeoutMs);
    waiters.push((m) => {
      clearTimeout(t);
      resolve(m);
    });
    if (!postToNative(msg)) {
      clearTimeout(t);
      resolve({ ok: false, error: 'no-bridge' });
    }
  });
}
