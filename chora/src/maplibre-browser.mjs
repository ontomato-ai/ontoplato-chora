import {setWorkerUrl} from '../node_modules/maplibre-gl/dist/maplibre-gl.mjs';
import workerScript from 'chora-maplibre-worker-source';

// Attachments run as inline scripts and have no adjacent worker asset.
setWorkerUrl(URL.createObjectURL(new Blob([workerScript],{type:'text/javascript'})));

export * from '../node_modules/maplibre-gl/dist/maplibre-gl.mjs';
