import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { AppLauncher } from '@capacitor/app-launcher';
import { Clipboard } from '@capacitor/clipboard';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

export const isNative = () => Capacitor.isNativePlatform();

// In the store apps the page origin is capacitor://localhost, which is useless in a link.
// Links we hand out (invites, password reset) use the public web address instead.
const PUBLIC_URL = (import.meta.env.VITE_PUBLIC_URL || '').replace(/\/+$/, '');
export const appOrigin = () => (isNative() && PUBLIC_URL ? PUBLIC_URL : location.origin);
export const privacyUrl = () => appOrigin() + '/privacy.html';

export function openExternal(url) {
  if (isNative()) return AppLauncher.openUrl({ url }).catch(() => window.open(url, '_blank'));
  window.open(url, '_blank', 'noopener');
}

export async function copyText(text) {
  if (isNative()) { await Clipboard.write({ string: text }); return; }
  await navigator.clipboard.writeText(text);
}

export const canShare = () => isNative() || !!navigator.share;
export async function shareText(text, title = 'Vivaham') {
  if (isNative()) { await Share.share({ title, text, dialogTitle: title }); return; }
  await navigator.share({ title, text });
}

// Called once at start. Does nothing in a normal browser.
export async function initNative({ onUrl, onBack }) {
  if (!isNative()) return;
  document.documentElement.classList.add('native', 'native-' + Capacitor.getPlatform());

  // links to other sites (WhatsApp, Maps, ...) open outside the app, not inside its window
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (/^https?:\/\//i.test(href) && new URL(href).origin !== location.origin) { e.preventDefault(); openExternal(href); }
  }, true);

  try { await StatusBar.setStyle({ style: Style.Dark }); } catch { /* not on this OS version */ }
  try { await StatusBar.setBackgroundColor({ color: '#A3122A' }); } catch { /* iOS has no colour call */ }

  App.addListener('appUrlOpen', (e) => { if (e?.url) onUrl(e.url); });
  App.addListener('backButton', (e) => onBack(e?.canGoBack, () => App.exitApp()));

  try { await SplashScreen.hide(); } catch { /* already hidden */ }
}
