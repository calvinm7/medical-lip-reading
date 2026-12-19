export type ThemePref = "auto" | "light" | "dark";

const KEY = "theme";

export function getThemePref(): ThemePref {
  if (typeof localStorage === "undefined") return "auto";
  const v = localStorage.getItem(KEY);
  return v === "light" || v === "dark" ? v : "auto";
}

export function setThemePref(pref: ThemePref): void {
  if (pref === "auto") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, pref);
  applyTheme(pref);
}

export function applyTheme(pref: ThemePref = getThemePref()): void {
  const dark =
    pref === "dark" ||
    (pref === "auto" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

export function cycleThemePref(current: ThemePref): ThemePref {
  return current === "auto" ? "light" : current === "light" ? "dark" : "auto";
}
