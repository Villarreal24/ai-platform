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
        /* ── Surface semantic tokens (light ↔ dark) ── */
        "surface.base": {
          value: {
            base: "{colors.surfaceLight.base}",
            _osDark: "{colors.surfaceDark.base}",
          },
        },
        "surface.raised": {
          value: {
            base: "{colors.surfaceLight.raised}",
            _osDark: "{colors.surfaceDark.raised}",
          },
        },
        "surface.overlay": {
          value: {
            base: "{colors.surfaceLight.overlay}",
            _osDark: "{colors.surfaceDark.overlay}",
          },
        },
        "surface.border": {
          value: {
            base: "{colors.surfaceLight.border}",
            _osDark: "{colors.surfaceDark.border}",
          },
        },
        "surface.borderSubtle": {
          value: {
            base: "{colors.surfaceLight.borderSubtle}",
            _osDark: "{colors.surfaceDark.borderSubtle}",
          },
        },
        /* ── Text semantic tokens (light ↔ dark) ── */
        "text.primary": {
          value: {
            base: "{colors.textLight.primary}",
            _osDark: "{colors.textDark.primary}",
          },
        },
        "text.secondary": {
          value: {
            base: "{colors.textLight.secondary}",
            _osDark: "{colors.textDark.secondary}",
          },
        },
        "text.muted": {
          value: {
            base: "{colors.textLight.muted}",
            _osDark: "{colors.textDark.muted}",
          },
        },
        "text.inverse": {
          value: {
            base: "{colors.textLight.inverse}",
            _osDark: "{colors.textDark.inverse}",
          },
        },
      },
    },
  },
});

export const system = createSystem(defaultConfig, config);
