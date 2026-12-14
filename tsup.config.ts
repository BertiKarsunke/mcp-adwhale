// tsup.config.ts
import { defineConfig } from "tsup";

export default defineConfig({
	entry: ["src/index.ts"],
	format: ["esm"],
	dts: true,
	clean: true,
	minify: true,
	banner: {
		js: "#!/usr/bin/env node", // CLI 실행을 위한 Shebang 필수 추가
	},
});