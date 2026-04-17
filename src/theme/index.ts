import { createSystem, defaultConfig, defineConfig } from "@chakra-ui/react";
import { colors } from "./tokens/colors";
import {
  fonts,
  fontSizes,
  fontWeights,
  lineHeights,
  letterSpacings,
} from "./tokens/typography";
import { spacing, radii } from "./tokens/spacing";
import { shadows } from "./tokens/shadows";

const config = defineConfig({
  theme: {
    tokens: {
      colors,
      fonts,
      fontSizes,
      fontWeights,
      lineHeights,
      letterSpacings,
      spacing,
      radii,
      shadows,
    },
    semanticTokens: {
      colors: {
        /* ── Surface / text: single values (dark palette) so SSR and browser match — no `prefers-color-scheme` branches that diverge on hydration. ── */
        surface: {
          base: { value: "{colors.surfaceDark.base}" },
          raised: { value: "{colors.surfaceDark.raised}" },
          overlay: { value: "{colors.surfaceDark.overlay}" },
          border: { value: "{colors.surfaceDark.border}" },
          borderSubtle: { value: "{colors.surfaceDark.borderSubtle}" },
        },
        text: {
          primary: { value: "{colors.textDark.primary}" },
          secondary: { value: "{colors.textDark.secondary}" },
          muted: { value: "{colors.textDark.muted}" },
          inverse: { value: "{colors.textDark.inverse}" },
        },
      },
    },
  },
});

export const system = createSystem(defaultConfig, config);
