import React from 'react';

import { useRailway } from '../context/RailwayContext';

interface LogoFerroviaAtivaProps {
  variant?: 'full' | 'compact' | 'monogram';
  theme?: 'dark' | 'light';
  className?: string;
  height?: number | string;
  showSubtitle?: boolean;
  onLogoClick?: () => void;
}

const CANDIDATE_MONOGRAM_PATHS = [
  '/monograma-fa-original.png',
  '/LOGO FERROVIA ATIVA.png',
  '/logo-ferrovia-ativa.png',
  '/monograma-fa.png',
  '/monograma.png',
  '/desenho logo ferrovia ativa.png',
  '/desenho-logo-ferrovia-ativa.png',
  '/monograma-fa.svg',
];

export const MonogramaFA: React.FC<{
  className?: string;
  size?: number | string;
  idSuffix?: string;
  onClick?: () => void;
  title?: string;
}> = ({ className = 'h-8 sm:h-9 w-auto', size, idSuffix = 'main', onClick, title }) => {
  const [imgIdx, setImgIdx] = React.useState(0);
  const gradId = `faMonogramGrad-${idSuffix}`;
  const glowId = `faApexGlow-${idSuffix}`;

  let customLogo: string | null = null;
  try {
    const railway = useRailway();
    customLogo = railway?.customLogoUrl || null;
  } catch {
    // RailwayContext optional fallback
  }

  const effectiveSrc = customLogo || (imgIdx < CANDIDATE_MONOGRAM_PATHS.length ? CANDIDATE_MONOGRAM_PATHS[imgIdx] : null);

  if (effectiveSrc) {
    return (
      <img
        src={effectiveSrc}
        alt="Logo Oficial Ferrovia Ativa"
        onClick={onClick}
        className={`${className} object-contain shrink-0 ${
          onClick ? 'cursor-pointer' : ''
        }`}
        style={size ? { width: size, height: 'auto' } : undefined}
        onError={() => {
          if (!customLogo) {
            setImgIdx((prev) => prev + 1);
          }
        }}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 760 400"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      onClick={onClick}
      className={`${className} ${onClick ? 'cursor-pointer' : ''}`}
      style={size ? { width: size, height: 'auto' } : undefined}
      aria-label="Monograma Ferrovia Ativa"
    >
      <defs>
        <linearGradient id={gradId} x1="10%" y1="90%" x2="72%" y2="8%">
          <stop offset="0%" stopColor="#051C33" />
          <stop offset="20%" stopColor="#082B4E" />
          <stop offset="42%" stopColor="#006280" />
          <stop offset="66%" stopColor="#009CB0" />
          <stop offset="86%" stopColor="#00CAD2" />
          <stop offset="100%" stopColor="#14E1E8" />
        </linearGradient>

        <radialGradient id={glowId} cx="62%" cy="15%" r="45%">
          <stop offset="0%" stopColor="#22EDF4" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#008EA2" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g id="monograma-fa-symbol" fill={`url(#${gradId})`}>
        {/* 1. The Letter "F" */}
        <path
          d="M 68,48 
             C 68,26 84,15 108,15 
             L 326,15 
             L 278,92 
             L 165,92 
             L 165,148 
             L 282,148 
             L 282,198 
             L 165,198 
             L 165,322 
             L 68,322 
             Z"
        />

        {/* 2. The Letter "A" */}
        <path
          d="M 344,15 
             L 396,15 
             C 424,15 444,28 456,52 
             L 588,322 
             L 508,322 
             L 384,124 
             L 242,322 
             L 182,322 
             Z"
        />

        {/* 3. Crossbar of "A" extending from right rail */}
        <path
          d="M 346,206 
             L 444,206 
             L 420,250 
             L 364,250 
             C 350,250 340,236 340,222 
             Z"
        />

        {/* 4. Left Rail */}
        <path
          d="M 126,364 
             L 155,364 
             C 204,324 274,256 348,206 
             L 340,206 
             C 268,256 195,324 126,364 
             Z"
        />

        {/* 5. Right Rail */}
        <path
          d="M 390,364 
             L 416,364 
             C 392,316 368,258 358,206 
             L 344,206 
             C 352,254 374,316 390,364 
             Z"
        />

        {/* 6. Ballast Foundation Wedges at Bottom Left */}
        <polygon points="56,364 150,364 175,338 90,338" />
        <polygon points="40,384 138,384 152,368 62,368" opacity="0.9" />

        {/* 7. Ballast Foundation Wedges at Bottom Right */}
        <polygon points="424,364 534,364 498,338 398,338" />
        <polygon points="436,384 522,384 535,368 448,368" opacity="0.9" />

        {/* 8. Perspective Railroad Ties (Dormentes) */}
        <polygon points="174,358 392,358 388,342 186,342" />
        <polygon points="196,334 384,334 380,320 206,320" />
        <polygon points="216,312 376,312 372,299 224,299" />
        <polygon points="234,292 368,292 365,281 241,281" />
        <polygon points="250,274 361,274 358,264 256,264" />
        <polygon points="265,257 355,257 352,248 271,248" />
        <polygon points="278,242 349,242 347,234 283,234" />
        <polygon points="290,228 344,228 342,221 294,221" />
        <polygon points="301,216 339,216 338,211 304,211" />
      </g>

      {/* Luminous glow overlay over apex of A */}
      <path
        d="M 344,15 L 396,15 C 424,15 444,28 456,52 L 490,124 L 384,124 Z"
        fill={`url(#${glowId})`}
        style={{ mixBlendMode: 'screen' }}
      />
    </svg>
  );
};

export const LogoFerroviaAtiva: React.FC<LogoFerroviaAtivaProps> = ({
  variant = 'full',
  theme = 'dark',
  className = '',
  height,
  onLogoClick,
}) => {
  if (variant === 'monogram') {
    return (
      <div className={`inline-flex items-center justify-center relative ${className}`}>
        <MonogramaFA
          size={height || 36}
          className="w-auto h-full"
          idSuffix={`mono-${theme}`}
          onClick={onLogoClick}
        />
      </div>
    );
  }

  const logo = (
    <img
      src="/logo-ferrovia-ativa-original.png"
      alt="Ferrovia Ativa — Gestão Ferroviária"
      className="block h-auto max-h-full w-full object-contain"
      style={height ? { height, width: 'auto' } : undefined}
    />
  );

  const containerClassName = `inline-flex w-48 max-w-full items-center justify-center ${className}`;

  return onLogoClick ? (
    <button type="button" onClick={onLogoClick} aria-label="Ir para o Dashboard" className={`${containerClassName} cursor-pointer transition-[filter] duration-300 hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300`}>
      {logo}
    </button>
  ) : (
    <div className={containerClassName}>{logo}</div>
  );
};
