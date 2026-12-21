/**
 * 1vest — thème pour React (web). Généré depuis tokens.json (design system 1vest).
 * Les couleurs sont des variables CSS : charger exports/web/onevest-tokens.css, puis poser
 * data-theme="light" | "dark" | "contrast" sur <html> (ou laisser la préférence système).
 * `colorValues` donne les valeurs résolues par thème (graphiques, canvas, tests).
 */
export const themes = ["light", "dark", "contrast"] as const;
export type ThemeName = (typeof themes)[number];

export const color = {
  "text": "var(--text)",
  "textMuted": "var(--text-muted)",
  "textDisabled": "var(--text-disabled)",
  "textOnInverse": "var(--text-on-inverse)",
  "textLink": "var(--text-link)",
  "textAccent": "var(--text-accent)",
  "bg": "var(--bg)",
  "surface": "var(--surface)",
  "surfaceAlt": "var(--surface-alt)",
  "surfaceRaised": "var(--surface-raised)",
  "surfaceInverse": "var(--surface-inverse)",
  "border": "var(--border)",
  "borderStrong": "var(--border-strong)",
  "borderInput": "var(--border-input)",
  "focusRing": "var(--focus-ring)",
  "focusRingInverse": "var(--focus-ring-inverse)",
  "accent": "var(--accent)",
  "actionPrimary": "var(--action-primary)",
  "actionPrimaryHover": "var(--action-primary-hover)",
  "actionPrimaryPressed": "var(--action-primary-pressed)",
  "actionSecondary": "var(--action-secondary)",
  "actionDanger": "var(--action-danger)",
  "actionDisabled": "var(--action-disabled)",
  "onActionPrimary": "var(--on-action-primary)",
  "onActionDanger": "var(--on-action-danger)",
  "stateHover": "var(--state-hover)",
  "statePressed": "var(--state-pressed)",
  "stateSelected": "var(--state-selected)",
  "stateSelectedIndicator": "var(--state-selected-indicator)",
  "statusError": "var(--status-error)",
  "statusErrorBg": "var(--status-error-bg)",
  "statusWarning": "var(--status-warning)",
  "statusWarningBg": "var(--status-warning-bg)",
  "statusSuccess": "var(--status-success)",
  "statusSuccessBg": "var(--status-success-bg)",
  "statusInfo": "var(--status-info)",
  "statusInfoBg": "var(--status-info-bg)",
  "data1": "var(--data-1)",
  "data2": "var(--data-2)",
  "data3": "var(--data-3)",
  "data4": "var(--data-4)",
  "data5": "var(--data-5)",
  "data6": "var(--data-6)",
  "dataPositive": "var(--data-positive)",
  "dataNegative": "var(--data-negative)",
  "scrim": "var(--scrim)"
} as const;

export const colorValues: Record<ThemeName, Record<keyof typeof color, string>> = {
  "light": {
    "text": "#23282f",
    "textMuted": "#565a60",
    "textDisabled": "#9c9a96",
    "textOnInverse": "#ffffff",
    "textLink": "#2f5577",
    "textAccent": "#7f5730",
    "bg": "#f4f3f1",
    "surface": "#ffffff",
    "surfaceAlt": "#f4f3f1",
    "surfaceRaised": "#ffffff",
    "surfaceInverse": "#23282f",
    "border": "#e1ded9",
    "borderStrong": "#85888d",
    "borderInput": "#85888d",
    "focusRing": "#2f5577",
    "focusRingInverse": "#dcbd96",
    "accent": "#dcbd96",
    "actionPrimary": "#23282f",
    "actionPrimaryHover": "#3a4049",
    "actionPrimaryPressed": "#1a1e24",
    "actionSecondary": "#23282f",
    "actionDanger": "#c62828",
    "actionDisabled": "#e6e4e0",
    "onActionPrimary": "#ffffff",
    "onActionDanger": "#ffffff",
    "stateHover": "rgba(35,40,47,0.06)",
    "statePressed": "rgba(35,40,47,0.12)",
    "stateSelected": "#ecebe8",
    "stateSelectedIndicator": "#23282f",
    "statusError": "#c62828",
    "statusErrorBg": "#fdecec",
    "statusWarning": "#8a5300",
    "statusWarningBg": "#fff4dc",
    "statusSuccess": "#2f6650",
    "statusSuccessBg": "#e6efe9",
    "statusInfo": "#2f5577",
    "statusInfoBg": "#ecebe8",
    "data1": "#23282f",
    "data2": "#34506f",
    "data3": "#2f6650",
    "data4": "#a35f00",
    "data5": "#c2464a",
    "data6": "#262626",
    "dataPositive": "#2f6650",
    "dataNegative": "#c62828",
    "scrim": "rgba(17,20,24,0.48)"
  },
  "dark": {
    "text": "#f1efec",
    "textMuted": "#b7b3ad",
    "textDisabled": "#6b6e73",
    "textOnInverse": "#ffffff",
    "textLink": "#a9c1da",
    "textAccent": "#dcbd96",
    "bg": "#121417",
    "surface": "#1b1f24",
    "surfaceAlt": "#171a1e",
    "surfaceRaised": "#23282f",
    "surfaceInverse": "#2c323a",
    "border": "#2f353d",
    "borderStrong": "#858b93",
    "borderInput": "#858b93",
    "focusRing": "#dcbd96",
    "focusRingInverse": "#dcbd96",
    "accent": "#dcbd96",
    "actionPrimary": "#dcbd96",
    "actionPrimaryHover": "#e8d2b5",
    "actionPrimaryPressed": "#c9a57a",
    "actionSecondary": "#f1efec",
    "actionDanger": "#f28b82",
    "actionDisabled": "#262b31",
    "onActionPrimary": "#23282f",
    "onActionDanger": "#2b0a0a",
    "stateHover": "rgba(255,255,255,0.08)",
    "statePressed": "rgba(255,255,255,0.14)",
    "stateSelected": "#2a3038",
    "stateSelectedIndicator": "#dcbd96",
    "statusError": "#ff8f87",
    "statusErrorBg": "#3a1619",
    "statusWarning": "#ffc56e",
    "statusWarningBg": "#33250b",
    "statusSuccess": "#8fc4a8",
    "statusSuccessBg": "#14241c",
    "statusInfo": "#a9c1da",
    "statusInfoBg": "#172330",
    "data1": "#ebe9e6",
    "data2": "#9fb3c8",
    "data3": "#6f9a83",
    "data4": "#b0814f",
    "data5": "#ff6b6b",
    "data6": "#7a7a7a",
    "dataPositive": "#8fc4a8",
    "dataNegative": "#ff8f87",
    "scrim": "rgba(0,0,0,0.64)"
  },
  "contrast": {
    "text": "#0f1114",
    "textMuted": "#33373c",
    "textDisabled": "#5f6267",
    "textOnInverse": "#ffffff",
    "textLink": "#1d3a55",
    "textAccent": "#5c3d1f",
    "bg": "#ffffff",
    "surface": "#ffffff",
    "surfaceAlt": "#f4f3f1",
    "surfaceRaised": "#ffffff",
    "surfaceInverse": "#23282f",
    "border": "#5f6267",
    "borderStrong": "#23282f",
    "borderInput": "#23282f",
    "focusRing": "#000000",
    "focusRingInverse": "#dcbd96",
    "accent": "#dcbd96",
    "actionPrimary": "#0f1114",
    "actionPrimaryHover": "#2f353d",
    "actionPrimaryPressed": "#000000",
    "actionSecondary": "#0f1114",
    "actionDanger": "#a31515",
    "actionDisabled": "#e4e1dc",
    "onActionPrimary": "#ffffff",
    "onActionDanger": "#ffffff",
    "stateHover": "rgba(17,20,24,0.10)",
    "statePressed": "rgba(17,20,24,0.18)",
    "stateSelected": "#e2dfda",
    "stateSelectedIndicator": "#0f1114",
    "statusError": "#a31515",
    "statusErrorBg": "#fdecec",
    "statusWarning": "#6b4100",
    "statusWarningBg": "#fff4dc",
    "statusSuccess": "#1f4d3b",
    "statusSuccessBg": "#e6efe9",
    "statusInfo": "#1d3a55",
    "statusInfoBg": "#ecebe8",
    "data1": "#0f1114",
    "data2": "#24405e",
    "data3": "#1f4d3b",
    "data4": "#7a4700",
    "data5": "#9e2a2e",
    "data6": "#262626",
    "dataPositive": "#1f4d3b",
    "dataNegative": "#a31515",
    "scrim": "rgba(0,0,0,0.64)"
  }
};

export const space = {
  "space4": "4px",
  "space5": "5px",
  "space8": "8px",
  "space10": "10px",
  "space12": "12px",
  "space15": "15px",
  "space16": "16px",
  "space20": "20px",
  "space24": "24px",
  "space25": "25px",
  "space30": "30px",
  "space32": "32px",
  "space40": "40px",
  "space48": "48px",
  "space50": "50px",
  "space60": "60px",
  "space64": "64px",
  "space70": "70px"
} as const;
export const radius = {
  "radius4": "4px",
  "radius5": "5px",
  "radius8": "8px",
  "radiusPill": "23px",
  "radius9": "9px",
  "radiusPillXl": "100px",
  "radiusRound": "50%",
  "radiusCornerMd": "50px",
  "radiusCornerXl": "200px",
  "radius12": "12px",
  "radius16": "16px",
  "radiusFull": "999px",
  "radiusCornerSm": "24px",
  "radiusCornerLg": "48px"
} as const;
export const size = {
  "targetMin": "24px",
  "targetTouch": "44px",
  "targetTouchAndroid": "48px",
  "controlSm": "36px",
  "controlMd": "44px",
  "controlLg": "52px",
  "iconSm": "20px",
  "iconMd": "24px",
  "iconLg": "32px",
  "focusWidth": "2px",
  "focusWidthContrast": "3px",
  "focusOffset": "2px",
  "borderWidth": "1px",
  "borderWidthStrong": "2px",
  "illustrationSm": "40px",
  "illustrationMd": "72px",
  "illustrationLg": "120px"
} as const;
export const layout = {
  "gridColumnsCompact": "4",
  "gridColumnsMedium": "8",
  "gridColumnsExpanded": "12",
  "marginCompact": "16px",
  "marginMedium": "24px",
  "marginExpanded": "32px",
  "gutterCompact": "16px",
  "gutterExpanded": "24px",
  "contentMax": "1280px",
  "sidenavWidth": "280px"
} as const;
export const breakpoint = {
  "bp600": "600px",
  "bp768": "768px",
  "bp840": "840px",
  "bp1024": "1024px",
  "bp1200": "1200px",
  "bp1280": "1280px",
  "bp1400": "1400px",
  "bp1620": "1620px"
} as const;
export const duration = {
  "duration100": "100ms",
  "duration200": "200ms",
  "duration300": "300ms",
  "duration400": "400ms",
  "duration150": "150ms",
  "duration600": "600ms",
  "duration800": "800ms",
  "duration1200": "1200ms",
  "durationStagger": "60ms",
  "durationLoop": "1600ms",
  "durationReduced": "100ms"
} as const;
export const easing = {
  "easingStandard": "cubic-bezier(0.2, 0, 0, 1)",
  "easingEnter": "cubic-bezier(0, 0, 0, 1)",
  "easingExit": "cubic-bezier(0.3, 0, 1, 1)",
  "easingDraw": "cubic-bezier(0.65, 0, 0.35, 1)",
  "easingSettle": "cubic-bezier(0.3, 1.25, 0.5, 1)",
  "easingLinear": "cubic-bezier(0, 0, 1, 1)"
} as const;

/** Échelle typographique des applications (rem : suit la taille de texte du navigateur). */
export const typography = {
  "display": {
    "fontFamily": "var(--font-display)",
    "fontSize": "2.125rem",
    "lineHeight": 1.206,
    "fontWeight": 500
  },
  "title1": {
    "fontFamily": "var(--font-display)",
    "fontSize": "1.75rem",
    "lineHeight": 1.214,
    "fontWeight": 500
  },
  "title2": {
    "fontFamily": "var(--font-display)",
    "fontSize": "1.375rem",
    "lineHeight": 1.273,
    "fontWeight": 600
  },
  "title3": {
    "fontFamily": "var(--font-display)",
    "fontSize": "1.25rem",
    "lineHeight": 1.25,
    "fontWeight": 600
  },
  "headline": {
    "fontFamily": "var(--font-text)",
    "fontSize": "1.0625rem",
    "lineHeight": 1.294,
    "fontWeight": 600
  },
  "body": {
    "fontFamily": "var(--font-text)",
    "fontSize": "1rem",
    "lineHeight": 1.5,
    "fontWeight": 400
  },
  "callout": {
    "fontFamily": "var(--font-text)",
    "fontSize": "1rem",
    "lineHeight": 1.375,
    "fontWeight": 400
  },
  "subhead": {
    "fontFamily": "var(--font-text)",
    "fontSize": "0.9375rem",
    "lineHeight": 1.333,
    "fontWeight": 400
  },
  "label": {
    "fontFamily": "var(--font-text)",
    "fontSize": "0.9375rem",
    "lineHeight": 1.333,
    "fontWeight": 600
  },
  "footnote": {
    "fontFamily": "var(--font-text)",
    "fontSize": "0.8125rem",
    "lineHeight": 1.385,
    "fontWeight": 400
  },
  "caption": {
    "fontFamily": "var(--font-text)",
    "fontSize": "0.75rem",
    "lineHeight": 1.333,
    "fontWeight": 400
  },
  "figure": {
    "fontFamily": "var(--font-display)",
    "fontSize": "2.5rem",
    "lineHeight": 1.1,
    "fontWeight": 300,
    "fontVariantNumeric": "tabular-nums"
  }
} as const;

export function setTheme(name: ThemeName | 'system'): void {
  const root = document.documentElement;
  if (name === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', name);
}
