/** What is different on the Android app: no desktop bridge, no folder picker, read-only by default. */
import { useEffect, useState } from "react";

export const isTablet = () => !window.atlas && !!(window as any).Capacitor;

// never stored: every start of the app is read-only again
let writing = false;

export const setTabletWrite = (value: boolean) => {
  writing = value;
  window.dispatchEvent(new Event("atlas-tablet-write"));
};

export const useTabletWrite = () => {
  const [value, setValue] = useState(writing);
  useEffect(() => {
    const on = () => setValue(writing);
    window.addEventListener("atlas-tablet-write", on);
    return () => window.removeEventListener("atlas-tablet-write", on);
  }, []);
  return value;
};

/** two questions in a row, both must be accepted */
export const confirmTwice = (first: string, second: string) =>
  window.confirm(first) && window.confirm(second);
