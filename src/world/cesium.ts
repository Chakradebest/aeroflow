/**
 * CesiumJS, with the few parts that it exports but doesn't describe. They are used for the
 * photos on roofs. Check them when updating Cesium.
 */
import * as engine from '@cesium/engine';

export * from '@cesium/engine';

interface Picture {
  generateMipmap(): void;
  destroy(): void;
}
type Undescribed = {
  Texture: new (options: { context: unknown; source: unknown; sampler?: unknown }) => Picture;
  Sampler: new (options: Record<string, unknown>) => unknown;
  TextureWrap: { REPEAT: number };
};
const { Texture, Sampler, TextureWrap } = engine as unknown as Undescribed;
export { Sampler, Texture, TextureWrap };
