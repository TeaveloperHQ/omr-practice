import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 빌드 결과는 저장소 루트 assets/web 으로 — Go 가 //go:embed 로 exe 에 넣는다 (teaveloper 포털은 go build 만 한다).
// 개발: 교실 서버(go run . 또는 exe, 포트 8110)를 켜 두고 npm run dev:tab → http://localhost:53100
// 서버 없이 화면만: http://localhost:53100/demo
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../../assets/web", emptyOutDir: true },
  server: {
    host: true, // 같은 와이파이의 태블릿에서 http://<이 PC 주소>:53100 으로 펜 시험
    port: 53100,
    strictPort: true,
    proxy: { "/api": "http://localhost:8110" },
  },
});
