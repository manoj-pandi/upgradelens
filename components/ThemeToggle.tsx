"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { MonitorIcon, MoonIcon, SunIcon } from "./Icons";

const OPTIONS = [
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "system", label: "System", Icon: MonitorIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
];

// ---------- Are we in the browser yet? ----------
const subscribeToNothing = () => {
  return () => {};
};
const useIsInBrowser = () => {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
};

const ThemeToggle = () => {
  const { theme, setTheme } = useTheme();
  const isMounted = useIsInBrowser();

  return (
    <fieldset className="flex rounded-lg border border-line p-0.5">
      <legend className="sr-only">Theme</legend>

      {OPTIONS.map((option) => {
        const Icon = option.Icon;
        const isSelected = isMounted && theme === option.value;

        return (
          <label
            key={option.value}
            title={option.label}
            className="flex size-11 cursor-pointer items-center justify-center rounded-md text-muted hover:text-foreground has-checked:bg-subtle has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-focus"
          >
            <input
              type="radio"
              name="theme"
              value={option.value}
              checked={isSelected}
              onChange={() => setTheme(option.value)}
              className="sr-only"
            />
            <Icon size={18} />
            <span className="sr-only">{option.label}</span>
          </label>
        );
      })}
    </fieldset>
  );
};

export default ThemeToggle;
