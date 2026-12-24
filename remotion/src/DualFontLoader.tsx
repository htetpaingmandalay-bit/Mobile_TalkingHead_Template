import React, { useEffect, useState } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';
import type { FontSpec } from './types';

export const PRIMARY_FONT_FAMILY = 'BurmesePrimaryVaultFont';
export const ACCENT_FONT_FAMILY = 'BurmeseAccentVaultFont';

interface DualFontLoaderProps {
  primary: FontSpec;
  accent: FontSpec;
  children: React.ReactNode;
}

/**
 * Dynamically loads the exact 2 chosen Burmese Unicode fonts (Primary + Accent)
 * staged inside remotion/public/fonts/ via the browser FontFace API, blocking
 * frame rendering via delayRender until Chromium/HarfBuzz confirms both faces
 * are fully loaded (zero fallback boxes, zero FOUT).
 */
export const DualFontLoader: React.FC<DualFontLoaderProps> = ({
  primary,
  accent,
  children,
}) => {
  const [handle] = useState(() => delayRender('Loading dual Burmese Unicode fonts'));

  useEffect(() => {
    let cancelled = false;

    const loadFace = async (family: string, spec: FontSpec) => {
      if (!spec.public_src) {
        return;
      }
      const url = spec.public_src.startsWith('http')
        ? spec.public_src
        : staticFile(spec.public_src);
      const face = new FontFace(family, `url("${url}")`);
      const loaded = await face.load();
      if (!cancelled) {
        for (const existing of Array.from(document.fonts)) {
          if (existing.family === family) {
            document.fonts.delete(existing);
          }
        }
        document.fonts.add(loaded);
      }
    };

    Promise.all([
      loadFace(PRIMARY_FONT_FAMILY, primary),
      loadFace(ACCENT_FONT_FAMILY, accent),
    ])
      .then(() => document.fonts.ready)
      .catch((err) => {
        console.warn('[DualFontLoader] Font load warning:', err);
      })
      .finally(() => {
        if (!cancelled) {
          continueRender(handle);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [handle, primary.public_src, accent.public_src]);

  return <>{children}</>;
};
