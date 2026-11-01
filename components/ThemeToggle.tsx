"use client";

// A three-way switch in the header: Light, System, or Dark.
// It uses real radio inputs, so keyboard arrows and screen readers work without extra code.
import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { MonitorIcon, MoonIcon, SunIcon } from "./Icons";

const OPTIONS = [
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "system", label: "System", Icon: MonitorIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
];

// ---------- Are we in the browser yet? ----------
// The server can't know which theme the user saved (it's stored in the browser), so on the server
// (and the browser's first render) we show no option as selected. Otherwise the server's HTML and the
// browser's HTML would differ, and React would warn about a "hydration mismatch".
//
// The usual way is useState(false) + useEffect(() => setIsMounted(true)). This project's lint rules
// reject that ("react-hooks/set-state-in-effect"), because it renders the component twice.
//
// useSyncExternalStore is React's built-in way to read a value that can differ between server and browser.
// It takes three functions:
//   1. subscribe: how to listen for changes. Our value never changes, so it does nothing.
//   2. the value in the browser: true
//   3. the value on the server: false
const subscribeToNothing = () => {
  return () => {}; // the "stop listening" function, also nothing to do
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
          // The label is the visible button. The radio inside is hidden but still focusable and clickable.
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
            {/* Screen readers read this text; sighted users see the icon and the tooltip. */}
            <span className="sr-only">{option.label}</span>
          </label>
        );
      })}
    </fieldset>
  );
};

export default ThemeToggle;
