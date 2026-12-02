import { CanvasTexture, RepeatWrapping, SRGBColorSpace, Vector2 } from 'three';

export type TerrainTextureSet = Readonly<Record<'dirt' | 'mud' | 'grass' | 'rock' | 'moss' | 'asphalt', CanvasTexture>>;

const COLORS: Record<keyof TerrainTextureSet, [string, string]> = {
  dirt: ['#76533a', '#a47750'], mud: ['#382b25', '#6d4b37'], grass: ['#496d32', '#87a952'],
  rock: ['#666762', '#aaa89b'], moss: ['#5c7541', '#a6b878'], asphalt: ['#20252a', '#51575a'],
};

function tile(kind: keyof TerrainTextureSet, size: number, normal: boolean): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  const [a, b] = COLORS[kind];
  ctx.fillStyle = a; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 2; i++) {
    const x = (i * 47) % size; const y = (i * 83) % size;
    const r = 1 + ((i * 13) % Math.max(2, size / 18));
    ctx.fillStyle = i % 3 ? b : a;
    ctx.globalAlpha = 0.16 + (i % 5) * 0.035;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping; texture.wrapT = RepeatWrapping;
  if (!normal) texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createTerrainTextures(resolution = 512): TerrainTextureSet {
  return Object.fromEntries((Object.keys(COLORS) as Array<keyof TerrainTextureSet>).map((key) => [key, tile(key, resolution, false)])) as TerrainTextureSet;
}

export function createTerrainNormals(resolution = 512): TerrainTextureSet {
  return Object.fromEntries((Object.keys(COLORS) as Array<keyof TerrainTextureSet>).map((key) => [key, tile(key, resolution, true)])) as TerrainTextureSet;
}

export function disposeTerrainTextures(textures: TerrainTextureSet): void {
  for (const texture of Object.values(textures)) texture.dispose();
}

export const TERRAIN_TILE_SCALE = new Vector2(0.045, 0.045);
