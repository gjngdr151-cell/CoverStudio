import type {
  IconOverlayBlend,
  IconOverlayFit,
  IconOverlayStyle,
  IconLayerTintMode,
  IconSettings,
} from './studio';

export type IconLayerKind = 'raster';

export interface IconLayerBase {
  id: string;
  name: string;
  kind: IconLayerKind;
  visible: boolean;
  locked: boolean;
  order: number;
  assetId: string | null;
  sourceName: string;
  scale: number;
  x: number;
  y: number;
  rotation: number;
  fit: IconOverlayFit;
  opacity: number;
  shadow: number;
  tintEnabled: boolean;
  tintColor: string;
  tintMode: IconLayerTintMode;
  gradientFrom: string;
  gradientMid: string;
  gradientTo: string;
  gradientAngle: number;
  rimColor: string;
  rimWidth: number;
  shadowColor: string;
  blend: IconOverlayBlend;
  clipToMask: boolean;
  overlayStyle: IconOverlayStyle;
  overlayStyleDepth: number;
  overlayStyleGloss: number;
  overlayStyleLight: number;
}

export interface IconRasterLayer extends IconLayerBase {
  kind: 'raster';
}

export type IconLayer = IconRasterLayer;

export interface IconDocument {
  schemaVersion: 1;
  id: string;
  name: string;
  base: IconSettings;
  bgPhotoAssetId: string | null;
  bgPhotoName: string;
  customPlateAssetId: string | null;
  layers: IconLayer[];
  activeLayerId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface IconAssetRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  name: string;
  createdAt: number;
  byteSize: number;
}

export interface IconProjectRecord {
  id: string;
  name: string;
  document: IconDocument;
  thumbnailDataUrl: string | null;
  layerCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface IconHistorySnapshot {
  document: IconDocument;
  assetIds: string[];
  timestamp: number;
}

export interface IconExportedAsset {
  id: string;
  name: string;
  mimeType: string;
  width: number;
  height: number;
  dataUrl: string;
}

export interface IconProjectExportPayload {
  format: 'cover-studio-icon-project';
  schemaVersion: 1;
  exportedAt: number;
  project: {
    id: string;
    name: string;
    createdAt: number;
    updatedAt: number;
    document: IconDocument;
  };
  assets: Record<string, IconExportedAsset>;
}
