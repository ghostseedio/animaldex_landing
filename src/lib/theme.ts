export type Theme = "dark" | "light";

export const THEME_STORAGE_KEY = "animaldex-theme";
export const DEFAULT_THEME: Theme = "dark";

/** The browser's own bars around the page, in the page's colour (`<meta name="theme-color">`). */
export const THEME_COLOR: Record<Theme, string> = {dark: "#07100B", light: "#F4F6F1"};

// Runs in <head> before first paint so a reader who chose light never sees a dark
// frame. Pages are statically rendered with data-theme="dark"; only an explicit
// saved choice switches it, so the site stays dark by default whatever the OS says.
// It also says which store a phone installs from (`data-store`, as lib/store-platform reads it), so that a stored page
// shows a phone its own store's button and nothing moves once the scripts are there.
export const themeBootScript = `(function(d,n){try{var u=n.userAgent;if(/iPhone|iPad|iPod/i.test(u)||/Macintosh/i.test(u)&&n.maxTouchPoints>1)d.setAttribute("data-store","app_store");else if(/Android/i.test(u))d.setAttribute("data-store","google_play")}catch(e){}try{if(localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})==="light"){d.setAttribute("data-theme","light")}}catch(e){}})(document.documentElement,typeof navigator==="undefined"?{}:navigator)`;
