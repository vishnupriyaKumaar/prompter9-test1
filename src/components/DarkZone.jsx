import { useApp } from '../state/app.jsx';
import { darkTheme, themeVars } from '../modules/theme.js';

/** Keeps the theme's colours but stays dark, for areas that show the camera or the prompter. */
export default function DarkZone({ as: Tag = 'div', style, children, ...rest }) {
  const { theme } = useApp();
  const vars = themeVars(darkTheme(theme));
  delete vars.colorScheme;
  return <Tag {...rest} style={{ ...vars, colorScheme: 'dark', color: 'var(--color-ink)', ...style }}>{children}</Tag>;
}
