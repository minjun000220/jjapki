// Native (Capacitor) integration: Android back button, status bar colours.
import { Capacitor } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform();
// iPhone/iPad (app or Safari): iOS greys out files whose extension it doesn't know
// (.apkg) when <input accept> lists it, so we skip `accept` there.
export const isIOS = platform === 'ios' || (typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)));

export async function setupBackButton(navigate) {
  if (!isNative) return () => {};
  const { App } = await import('@capacitor/app');
  const handle = await App.addListener('backButton', () => {
    // close an open dialog first
    const closeBtn = [...document.querySelectorAll('.modal-head .icon-btn')].pop();
    if (closeBtn) { closeBtn.click(); return; }
    const path = window.location.pathname;
    if (path === '/app' || path === '/') App.exitApp();
    else if (path.startsWith('/app/study')) navigate('/app');
    else navigate('/app');
  });
  return () => handle.remove();
}

export async function syncStatusBar(dark, bg) {
  if (!isNative) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
    if (platform === 'android') await StatusBar.setBackgroundColor({ color: bg });
  } catch {}
}

/** Save a text file: browser download on the web, share sheet in the app. */
export async function saveTextFile(name, text, mime = 'application/json') {
  if (!isNative) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return;
  }
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const res = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  await Share.share({ title: name, files: [res.uri], dialogTitle: '백업 파일 저장' });
}
