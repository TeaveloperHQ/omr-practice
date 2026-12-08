import { createLightTheme, type BrandVariants, type Theme } from "@fluentui/react-components";

// teaveloper 공용 색 — 형제 앱(vector-soccer·science-debate)과 같은 #6366f1 → #8b5cf6 → #06b6d4 그라데이션의 남색 축.
const brand: BrandVariants = {
  10: "#05041a",
  20: "#12103a",
  30: "#1e1b4b",
  40: "#272361",
  50: "#312e81",
  60: "#3730a3",
  70: "#4338ca",
  80: "#4f46e5",
  90: "#6366f1",
  100: "#7c83f5",
  110: "#a5b4fc",
  120: "#c7d2fe",
  130: "#e0e7ff",
  140: "#eef2ff",
  150: "#f5f7ff",
  160: "#fafbff",
};

export const brandTheme: Theme = {
  ...createLightTheme(brand),
  fontFamilyBase: 'system-ui, "Noto Sans KR", "Malgun Gothic", sans-serif',
  borderRadiusMedium: "8px",
  borderRadiusLarge: "12px",
};

/** 제목·큰 버튼에 쓰는 teaveloper 그라데이션 */
export const BRAND_GRADIENT = "linear-gradient(135deg,#6366f1,#8b5cf6 50%,#06b6d4)";
