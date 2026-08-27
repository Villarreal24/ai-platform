import { defineRecipe } from "@chakra-ui/react";

export const buttonRecipe = defineRecipe({
  base: {
    fontWeight: "medium",
    borderRadius: "md",
    transition: "all 0.15s ease",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "2",
  },
  variants: {
    variant: {
      primary: {
        bg: "brand.500",
        color: "white",
        _hover: { bg: "brand.600" },
      },
      secondary: {
        bg: "surface.overlay",
        color: "text.primary",
        border: "1px solid",
        borderColor: "surface.border",
        _hover: { bg: "surface.border" },
      },
      ghost: {
        bg: "transparent",
        color: "text.secondary",
        _hover: { bg: "surface.overlay", color: "text.primary" },
      },
    },
    size: {
      sm: { px: "3", py: "1.5", fontSize: "sm" },
      md: { px: "4", py: "2", fontSize: "sm" },
      lg: { px: "6", py: "3", fontSize: "md" },
    },
  },
  defaultVariants: {
    variant: "primary",
    size: "md",
  },
});
