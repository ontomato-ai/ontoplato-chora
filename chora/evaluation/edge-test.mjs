import {fileURLToPath} from 'node:url';

// Scope the macOS standard-stream relay to test browsers launched here.
export const edgeLaunch=process.platform==='darwin'
  ? {executablePath:fileURLToPath(new URL('./edge-test-launcher.py',import.meta.url))}
  : {channel:'msedge'};
