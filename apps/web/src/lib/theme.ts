/**
 * Theme (D-069): "system" (default) follows prefers-color-scheme live; "light"/"dark" override it. The choice is a
 * first-party cookie (ar_theme, 1 year) read by an inline script before first paint, so there is no flash and
 * static pages stay static. The script sets html[data-theme] and exposes window.__arSetTheme for the menu.
 */
export type ThemeChoice = "system" | "light" | "dark";
export const THEME_COOKIE = "ar_theme";

export const themeScript = `(function(){try{var d=document.documentElement,q=matchMedia('(prefers-color-scheme: dark)'),m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)/),c=m?m[1]:'system';function a(){d.dataset.theme=c==='system'?(q.matches?'dark':'light'):c;d.dataset.themeChoice=c}a();q.addEventListener('change',function(){if(c==='system')a()});window.__arSetTheme=function(n){c=n;document.cookie='${THEME_COOKIE}='+n+'; Path=/; Max-Age='+(n==='system'?0:31536000)+'; SameSite=Lax';a()}}catch(e){}})();`;

declare global {
  interface Window {
    __arSetTheme?: (choice: ThemeChoice) => void;
  }
}
