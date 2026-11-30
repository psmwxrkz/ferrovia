import React from 'react';

interface EmblemaProps {
  className?: string;
  size?: number | string;
  idSuffix?: string;
}

/**
 * Definição centralizada de gradientes e efeitos de luz
 * rigorosamente sincronizados com a identidade visual oficial do Ferrovia Ativa.
 */
export const DefsGradienteFA: React.FC<{ id: string }> = ({ id }) => (
  <defs>
    {/* Gradiente Oficial Ferrovia Ativa: Azul Marinho Profundo -> Verde Oceânico / Teal -> Ciano Luminoso */}
    <linearGradient id={id} x1="5%" y1="95%" x2="95%" y2="5%">
      <stop offset="0%" stopColor="#051C33" />
      <stop offset="25%" stopColor="#082B4E" />
      <stop offset="55%" stopColor="#006381" />
      <stop offset="80%" stopColor="#009DB0" />
      <stop offset="100%" stopColor="#00CAD2" />
    </linearGradient>

    {/* Gradiente Ciano Ativo Vibrante */}
    <linearGradient id={`${id}-cyan`} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stopColor="#18E2E8" />
      <stop offset="60%" stopColor="#00CAD2" />
      <stop offset="100%" stopColor="#008294" />
    </linearGradient>

    {/* Gradiente Sutil para Preenchimento de Fundo Interno */}
    <linearGradient id={`${id}-soft`} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#082B4E" stopOpacity="0.12" />
      <stop offset="100%" stopColor="#00CAD2" stopOpacity="0.04" />
    </linearGradient>
  </defs>
);

/**
 * 1. Emblema do Módulo: DASHBOARD OPERACIONAL
 * Manômetro / velocímetro de controle operacional com trilho de perspectiva e telemetria ferroviária.
 * Estilo minimalista, elegante e perfeitamente legível em 16px e 32px.
 */
export const EmblemaDashboardFA: React.FC<EmblemaProps> = ({
  className = 'w-5 h-5',
  size,
  idSuffix = 'dash',
}) => {
  const gradId = `faDashGrad-${idSuffix}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={size ? { width: size, height: size } : undefined}
      aria-label="Emblema Dashboard Ferrovia Ativa"
    >
      <DefsGradienteFA id={gradId} />

      {/* Trilhos convergentes na base em perspectiva */}
      <path
        d="M 20 88 L 38 68 L 62 68 L 80 88 Z"
        fill={`url(#${gradId}-soft)`}
      />
      <line x1="28" y1="84" x2="72" y2="84" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />
      <line x1="34" y1="76" x2="66" y2="76" stroke={`url(#${gradId})`} strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
      <line x1="40" y1="69" x2="60" y2="69" stroke={`url(#${gradId}-cyan)`} strokeWidth="2" strokeLinecap="round" />

      {/* Trilho esquerdo e direito */}
      <line x1="22" y1="88" x2="40" y2="66" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />
      <line x1="78" y1="88" x2="60" y2="66" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />

      {/* Arco Principal do Manômetro / Gauge Operacional */}
      <path
        d="M 18 56 A 36 36 0 1 1 82 56"
        stroke={`url(#${gradId})`}
        strokeWidth="6"
        strokeLinecap="round"
      />

      {/* Arco de Telemetria Ciano Superior */}
      <path
        d="M 28 44 A 26 26 0 0 1 72 44"
        stroke={`url(#${gradId}-cyan)`}
        strokeWidth="3.5"
        strokeLinecap="round"
      />

      {/* Pips de Marcação de Eficiência (Marcadores Operacionais) */}
      <circle cx="24" cy="36" r="2.8" fill="#008294" />
      <circle cx="38" cy="22" r="3" fill="#009DB0" />
      <circle cx="50" cy="18" r="3.2" fill="#00CAD2" />
      <circle cx="62" cy="22" r="3" fill="#009DB0" />
      <circle cx="76" cy="36" r="2.8" fill="#008294" />

      {/* Ponteiro Indicador de Alta Performance em Ciano */}
      <polygon
        points="48,52 52,52 68,30 54,28"
        fill={`url(#${gradId}-cyan)`}
      />
      {/* Centro do Ponteiro */}
      <circle cx="50" cy="52" r="6" fill="#082B4E" stroke={`url(#${gradId}-cyan)`} strokeWidth="2" />
      <circle cx="50" cy="52" r="2.5" fill="#FFFFFF" />
    </svg>
  );
};

/**
 * 2. Emblema do Módulo: GESTÃO FERROVIÁRIA
 * A locomotiva moderna de carga pesada, com design frontal aerodinâmico,
 * cabine panorâmica e iluminação LED alinhada à marca Ferrovia Ativa.
 */
export const EmblemaGestaoFA: React.FC<EmblemaProps> = ({
  className = 'w-5 h-5',
  size,
  idSuffix = 'gestao',
}) => {
  const gradId = `faTremGrad-${idSuffix}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={size ? { width: size, height: size } : undefined}
      aria-label="Emblema Trem Gestão Ferroviária"
    >
      <DefsGradienteFA id={gradId} />

      {/* Trilhos e Dormentes na Base */}
      <line x1="12" y1="88" x2="88" y2="88" stroke={`url(#${gradId})`} strokeWidth="4" strokeLinecap="round" />
      <line x1="20" y1="94" x2="80" y2="94" stroke={`url(#${gradId})`} strokeWidth="2.5" strokeLinecap="round" opacity="0.4" />
      {/* Fixações e dormentes */}
      <line x1="24" y1="94" x2="28" y2="88" stroke={`url(#${gradId}-cyan)`} strokeWidth="2.5" strokeLinecap="round" />
      <line x1="48" y1="94" x2="52" y2="88" stroke={`url(#${gradId}-cyan)`} strokeWidth="2.5" strokeLinecap="round" />
      <line x1="72" y1="94" x2="76" y2="88" stroke={`url(#${gradId}-cyan)`} strokeWidth="2.5" strokeLinecap="round" />

      {/* Saia / Limpa-Trilhos Dianteiro */}
      <polygon
        points="24,78 32,84 68,84 76,78 72,74 28,74"
        fill="#082B4E"
        stroke={`url(#${gradId}-cyan)`}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Engate Ferroviário Central */}
      <rect x="45" y="79" width="10" height="5" rx="2" fill="#00CAD2" />

      {/* Corpo Principal da Locomotiva */}
      <path
        d="M 22 74 L 22 42 C 22 22, 34 14, 50 14 C 66 14, 78 22, 78 42 L 78 74 Z"
        fill={`url(#${gradId})`}
        stroke="#051C33"
        strokeWidth="2"
      />

      {/* Friso Cromado Horizontal / Divisor do Capô */}
      <line x1="22" y1="74" x2="78" y2="74" stroke="#00CAD2" strokeWidth="2.5" strokeLinecap="round" />

      {/* Para-brisa Panorâmico Curvado Moderno */}
      <path
        d="M 28 39 C 28 27, 36 22, 50 22 C 64 22, 72 27, 72 39 L 70 47 C 62 48.5, 38 48.5, 30 47 Z"
        fill="#051C33"
        stroke={`url(#${gradId}-cyan)`}
        strokeWidth="2"
      />
      {/* Reflexo Dinâmico no Vidro */}
      <line x1="36" y1="28" x2="44" y2="42" stroke="#18E2E8" strokeWidth="2.5" strokeLinecap="round" opacity="0.9" />
      <circle cx="62" cy="30" r="1.8" fill="#FFFFFF" opacity="0.9" />

      {/* Farol Principal Superior / Lanterna no Teto */}
      <circle cx="50" cy="16" r="3.6" fill="#00CAD2" stroke="#051C33" strokeWidth="1.5" />
      <circle cx="50" cy="16" r="1.8" fill="#FFFFFF" />

      {/* Faróis Dianteiros em LED (Barras Estilizadas Modernas) */}
      <rect x="26" y="56" width="12" height="4.5" rx="2.2" fill="#00CAD2" />
      <circle cx="32" cy="58.2" r="1.6" fill="#FFFFFF" />

      <rect x="62" y="56" width="12" height="4.5" rx="2.2" fill="#00CAD2" />
      <circle cx="68" cy="58.2" r="1.6" fill="#FFFFFF" />

      {/* Grade Frontal do Radiador Aerodinâmica */}
      <line x1="42" y1="56" x2="58" y2="56" stroke="#00CAD2" strokeWidth="2" strokeLinecap="round" />
      <line x1="36" y1="63" x2="64" y2="63" stroke={`url(#${gradId}-cyan)`} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="40" y1="69" x2="60" y2="69" stroke={`url(#${gradId}-cyan)`} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

export const EmblemaTremFA = EmblemaGestaoFA;

/**
 * 3. Emblema do Módulo: RELATÓRIO DE TURNO
 * Documento de passagem de turno com prancheta de alta precisão e
 * relógio analógico de ciclo operacional (07h-07h).
 */
export const EmblemaRelatorioTurnoFA: React.FC<EmblemaProps> = ({
  className = 'w-5 h-5',
  size,
  idSuffix = 'turno',
}) => {
  const gradId = `faTurnoGrad-${idSuffix}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={size ? { width: size, height: size } : undefined}
      aria-label="Emblema Relatório de Turno"
    >
      <DefsGradienteFA id={gradId} />

      {/* Prancheta / Folha de Relatório Operacional */}
      <rect
        x="14"
        y="14"
        width="52"
        height="72"
        rx="8"
        stroke={`url(#${gradId})`}
        strokeWidth="4"
        fill="#FFFFFF"
      />

      {/* Clip Metálico no Topo da Prancheta */}
      <rect x="28" y="9" width="24" height="10" rx="3.5" fill={`url(#${gradId})`} />
      <circle cx="40" cy="14" r="2.5" fill="#00CAD2" />

      {/* Linhas de Registro de Turno */}
      <line x1="22" y1="28" x2="48" y2="28" stroke={`url(#${gradId}-cyan)`} strokeWidth="3.5" strokeLinecap="round" />
      <line x1="22" y1="38" x2="52" y2="38" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />
      <line x1="22" y1="48" x2="44" y2="48" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />
      <line x1="22" y1="58" x2="38" y2="58" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />
      <line x1="22" y1="68" x2="34" y2="68" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />

      {/* Relógio do Ciclo Operacional 24h (Passagem de Turno) */}
      <circle
        cx="68"
        cy="66"
        r="22"
        fill="#FFFFFF"
        stroke={`url(#${gradId})`}
        strokeWidth="4.5"
      />
      {/* Fundo do mostrador com tonalidade ciano clara */}
      <circle cx="68" cy="66" r="17.5" fill="#E6FFFA" />

      {/* 4 Marcadores Cardinais dos Turnos (07h, 13h, 19h, 01h) */}
      <circle cx="68" cy="53" r="2.5" fill="#00CAD2" />
      <circle cx="81" cy="66" r="2.5" fill="#00CAD2" />
      <circle cx="68" cy="79" r="2.5" fill="#00CAD2" />
      <circle cx="55" cy="66" r="2.5" fill="#00CAD2" />

      {/* Ponteiros de Alta Precisão indicando horário exato */}
      <polyline
        points="68,56 68,66 75,70"
        stroke={`url(#${gradId}-cyan)`}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="68" cy="66" r="3" fill="#082B4E" />
      <circle cx="68" cy="66" r="1.2" fill="#FFFFFF" />
    </svg>
  );
};

/**
 * 4. Emblema do Módulo: CÂMERAS DAS BALANÇAS
 * Lente óptica industrial e sistema de visão computacional OCR para vagões e caminhões.
 */
export const EmblemaCamerasFA: React.FC<EmblemaProps> = ({
  className = 'w-5 h-5',
  size,
  idSuffix = 'cam',
}) => {
  const gradId = `faCamGrad-${idSuffix}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={size ? { width: size, height: size } : undefined}
      aria-label="Emblema Câmeras das Balanças"
    >
      <DefsGradienteFA id={gradId} />

      {/* Cantoneiras de Mira e Reconhecimento OCR (Retículo de Precisão) */}
      <path d="M 12 26 L 12 14 L 24 14" stroke={`url(#${gradId}-cyan)`} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 88 26 L 88 14 L 76 14" stroke={`url(#${gradId}-cyan)`} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 12 74 L 12 86 L 24 86" stroke={`url(#${gradId}-cyan)`} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 88 74 L 88 86 L 76 86" stroke={`url(#${gradId}-cyan)`} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* Corpo da Câmera Industrial Ferroviária */}
      <rect
        x="18"
        y="28"
        width="46"
        height="44"
        rx="9"
        stroke={`url(#${gradId})`}
        strokeWidth="4"
        fill="#082B4E"
      />

      {/* Protetor / Parasol da Lente Direita */}
      <path
        d="M 64 38 L 84 27 L 84 73 L 64 62 Z"
        fill={`url(#${gradId})`}
        stroke={`url(#${gradId})`}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Conjunto Óptico / Lente Principal com Anéis de Foco */}
      <circle cx="39" cy="50" r="16" stroke={`url(#${gradId}-cyan)`} strokeWidth="3.5" fill="#051C33" />
      <circle cx="39" cy="50" r="10" stroke="#00CAD2" strokeWidth="2.5" fill="#008294" />
      <circle cx="39" cy="50" r="4.5" fill="#18E2E8" />

      {/* Reflexo de Vidro Óptico na Lente */}
      <path d="M 45 44 A 8 8 0 0 0 37 42" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />

      {/* LED Indicador de Captura OCR Ativa */}
      <circle cx="26" cy="37" r="3.2" fill="#18E2E8" />
      <circle cx="26" cy="37" r="1.5" fill="#FFFFFF" />
    </svg>
  );
};

/**
 * 5. Emblema do Módulo: RELATÓRIOS
 * Centro de dados e inteligência analítica com barras de volumetria e curva de produtividade.
 */
export const EmblemaRelatoriosFA: React.FC<EmblemaProps> = ({
  className = 'w-5 h-5',
  size,
  idSuffix = 'relat',
}) => {
  const gradId = `faRelatGrad-${idSuffix}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={size ? { width: size, height: size } : undefined}
      aria-label="Emblema Relatórios Ferrovia Ativa"
    >
      <DefsGradienteFA id={gradId} />

      {/* Linha de Base / Trilho de Dados */}
      <line x1="14" y1="82" x2="86" y2="82" stroke={`url(#${gradId})`} strokeWidth="4.5" strokeLinecap="round" />

      {/* Colunas Analíticas Ascendentes de Alta Precisão */}
      <rect x="18" y="56" width="12" height="22" rx="3.5" fill={`url(#${gradId})`} />
      <rect x="34" y="42" width="12" height="36" rx="3.5" fill={`url(#${gradId})`} />
      <rect x="50" y="26" width="12" height="52" rx="3.5" fill={`url(#${gradId}-cyan)`} />
      <rect x="66" y="46" width="12" height="32" rx="3.5" fill={`url(#${gradId})`} />

      {/* Curva de Tendência de Alta Performance Ferroviária */}
      <polyline
        points="24,52 40,38 56,22 72,42 84,30"
        stroke="#18E2E8"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Ponto de Ápice Máximo de Produtividade */}
      <circle cx="56" cy="22" r="4.5" fill="#FFFFFF" stroke="#008294" strokeWidth="3" />
      <circle cx="84" cy="30" r="3.5" fill="#18E2E8" />
    </svg>
  );
};

/**
 * 6. Emblema do Módulo: COMO USAR (Guia Operacional)
 * Manual aberto minimalista com linhas de passo a passo e marcador ciano Ferrovia Ativa.
 */
export const EmblemaComoUsarFA: React.FC<EmblemaProps> = ({
  className = 'w-5 h-5',
  size,
  idSuffix = 'guia',
}) => {
  const gradId = `faGuiaGrad-${idSuffix}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={size ? { width: size, height: size } : undefined}
      aria-label="Emblema Como Usar Ferrovia Ativa"
    >
      <DefsGradienteFA id={gradId} />

      {/* Página esquerda do manual */}
      <path
        d="M 14 24 C 14 20, 17 18, 22 18 L 44 18 C 47.5 18, 50 20.5, 50 24 L 50 82 C 50 78.5, 47.5 76, 44 76 L 20 76 C 16.5 76, 14 73.5, 14 70 Z"
        fill="#FFFFFF"
        stroke={`url(#${gradId})`}
        strokeWidth="4.2"
        strokeLinejoin="round"
      />

      {/* Página direita do manual */}
      <path
        d="M 86 24 C 86 20, 83 18, 78 18 L 56 18 C 52.5 18, 50 20.5, 50 24 L 50 82 C 50 78.5, 52.5 76, 56 76 L 80 76 C 83.5 76, 86 73.5, 86 70 Z"
        fill={`url(#${gradId}-soft)`}
        stroke={`url(#${gradId})`}
        strokeWidth="4.2"
        strokeLinejoin="round"
      />

      {/* Linhas de orientação na página esquerda */}
      <line x1="23" y1="33" x2="41" y2="33" stroke={`url(#${gradId}-cyan)`} strokeWidth="3.5" strokeLinecap="round" />
      <line x1="23" y1="45" x2="41" y2="45" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />
      <line x1="23" y1="57" x2="37" y2="57" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />

      {/* Marcador de passo concluído / guia na página direita */}
      <circle cx="68" cy="46" r="11" fill="#082B4E" stroke={`url(#${gradId}-cyan)`} strokeWidth="2.8" />
      <polyline
        points="63,46.5 66.8,50.2 73.5,42.5"
        stroke="#18E2E8"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Marcador superior de página (fita de leitura) */}
      <path
        d="M 62 18 L 62 29 L 68 25.5 L 74 29 L 74 18 Z"
        fill={`url(#${gradId}-cyan)`}
      />
    </svg>
  );
};

