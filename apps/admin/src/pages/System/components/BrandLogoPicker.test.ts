import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareBrandLogo } from './BrandLogoPicker';

vi.mock('@umijs/max', () => ({ useIntl: vi.fn() }));

describe('prepareBrandLogo', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('rejects non-raster and oversized uploads before decoding', async () => {
    const decode = vi.fn();
    vi.stubGlobal('createImageBitmap', decode);
    await expect(
      prepareBrandLogo(
        new File(['<svg/>'], 'image.svg', { type: 'image/svg+xml' }),
      ),
    ).rejects.toThrow();
    await expect(
      prepareBrandLogo(
        new File([new Uint8Array(2097153)], 'image.png', { type: 'image/png' }),
      ),
    ).rejects.toThrow();
    expect(decode).not.toHaveBeenCalled();
  });

  it('preserves the aspect ratio, shrinks large encodings and releases the bitmap', async () => {
    const bitmap = { width: 320, height: 160, close: vi.fn() };
    const drawImage = vi.fn();
    const encoded = 'data:image/png;base64,abc=';
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValueOnce(encoded + 'a'.repeat(30000))
      .mockReturnValueOnce(encoded);
    await expect(
      prepareBrandLogo(
        new File(['input'], 'image.jpg', { type: 'image/jpeg' }),
      ),
    ).resolves.toBe(encoded);
    expect(drawImage.mock.calls).toEqual([
      [bitmap, 0, 0, 128, 64],
      [bitmap, 0, 0, 96, 48],
    ]);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });
});
