"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

// Tell React how to listen for changes to the OS "reduce motion" setting.
const subscribe = (onChange: () => void) => {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};

const getBrowserValue = () => window.matchMedia(QUERY).matches;

// On the server there is no window, so assume motion is fine.
const getServerValue = () => false;

// Returns true when the visitor asked their OS for less motion.
// Autoplaying sections use this to stand still.
const usePrefersReducedMotion = () => {
  return useSyncExternalStore(subscribe, getBrowserValue, getServerValue);
};

export default usePrefersReducedMotion;
