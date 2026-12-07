import { join } from "node:path";

export function rendererBuildConfiguration(home: string, directory: string) {
  return `import {exportConfiguration} from ${JSON.stringify(join(home, "apps/report/vite.config.ts"))};
const deadline=setTimeout(()=>process.exit(124),45000);deadline.unref();
export default {...exportConfiguration({installationRoot:${JSON.stringify(home)},cacheDir:${JSON.stringify(join(directory, ".vite"))},portableShell:true}),root:${JSON.stringify(join(home, "apps/report"))},build:{sourcemap:false,modulePreload:false,outDir:${JSON.stringify(join(directory, "dist"))},emptyOutDir:true}};
`;
}
