/** The Android app: no desktop bridge, and its WebView has no working folder picker. */
export const isTablet = () =>
  !window.atlas && (!!(window as any).Capacitor || !("showDirectoryPicker" in window));
