import React, { useState } from 'react';

const NEW_LOGO_SRC = '/assets/aistudio/file_000000002f6c8211924f07cfc82d79ec_784e0da1.png';
const WEBSITE_LOGO_SRC = NEW_LOGO_SRC;
const MODEL_LOGO_SRC = NEW_LOGO_SRC;

/**
 * OFFICIAL SUJITH AI WEBSITE LOGO
 * Renders the exact uploaded SUJITH AI medallion asset with SVG fallback.
 */
export function SujithBadgeLogo({ size = 44 }: { size?: number }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex aspect-square shrink-0 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-slate-200/70"
      >
        <svg viewBox="0 0 64 64" className="h-[78%] w-[78%]" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="sujithLogoGradBadge" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF0015" />
              <stop offset="55%" stopColor="#A100D6" />
              <stop offset="100%" stopColor="#5B00FF" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="22" stroke="url(#sujithLogoGradBadge)" strokeWidth="4" />
          <polygon points="32,22 40.6,27 40.6,37 32,42 23.4,37 23.4,27" stroke="url(#sujithLogoGradBadge)" strokeWidth="3.5" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }

  return (
    <span
      style={{ width: size, height: size }}
      className="inline-flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-sm ring-1 ring-slate-200/70"
    >
      <img
        src={WEBSITE_LOGO_SRC}
        alt="SUJITH AI"
        width={size}
        height={size}
        decoding="async"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover object-center"
      />
    </span>
  );
}

/**
 * OFFICIAL SUJITH AI MODELS LOGO
 * Renders the exact uploaded SUJITH AI model emblem asset with crisp SVG fallback.
 */
export function SujithModelLogo({ className = 'h-5 w-5' }: { className?: string }) {
  const [failed, setFailed] = useState(false);

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white ring-1 ring-slate-200/60 ${className}`}
    >
      {failed ? (
        <svg
          viewBox="0 0 64 64"
          className="h-[82%] w-[82%]"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="sujithLogoGradModel" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF0015" />
              <stop offset="55%" stopColor="#A100D6" />
              <stop offset="100%" stopColor="#5B00FF" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="22" stroke="url(#sujithLogoGradModel)" strokeWidth="4.5" />
          <polygon points="32,22 40.6,27 40.6,37 32,42 23.4,37 23.4,27" stroke="url(#sujithLogoGradModel)" strokeWidth="4" strokeLinejoin="round" />
        </svg>
      ) : (
        <img
          src={MODEL_LOGO_SRC}
          alt="SUJITH AI Model"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover object-center"
        />
      )}
    </span>
  );
}

/**
 * UNIFIED MODEL BRAND LOGO DISPATCHER
 * Renders the exact official SUJITH AI model logo across all SUJITH models.
 */
export function ModelBrandLogo({
  className = 'h-5 w-5',
}: {
  style?: string;
  className?: string;
}) {
  return <SujithModelLogo className={className} />;
}
