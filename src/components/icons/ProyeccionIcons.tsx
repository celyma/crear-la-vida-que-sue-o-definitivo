import React from 'react';
import type { ProjectionIconKey } from '../../types.ts';

interface KawaiiIconProps {
  className?: string;
}

const STROKE = '#3D2C2E';

function StickerBase({
  className = 'w-16 h-16',
  title,
  children,
}: {
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <svg
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} shrink-0 select-none`}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {children}
    </svg>
  );
}

/** 1. Monoambiente: casita/edificio pequeño con llave kawaii y plantita */
export function IconMonoambiente({ className = 'w-16 h-16' }: KawaiiIconProps) {
  return (
    <StickerBase className={className} title="Alquilar un monoambiente">
      <circle cx="48" cy="48" r="43" fill="#FFF3B0" stroke={STROKE} strokeWidth="2.8" />
      <circle cx="48" cy="48" r="37" fill="#FFFDF5" opacity="0.6" />
      {/* Sparkles */}
      <path d="M18 28L20 23L22 28L27 30L22 32L20 37L18 32L13 30Z" fill="#FF9F43" stroke={STROKE} strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="77" cy="24" r="3" fill="#FF7F50" />
      {/* Building body */}
      <rect x="26" y="34" width="38" height="40" rx="7" fill="#FFFDF5" stroke={STROKE} strokeWidth="2.8" />
      {/* Roof awning */}
      <path d="M21 36C21 29 27 25 34 25H56C63 25 69 29 69 36C69 39 66.5 41 63.5 41H26.5C23.5 41 21 39 21 36Z" fill="#FF7F50" stroke={STROKE} strokeWidth="2.8" strokeLinejoin="round" />
      <path d="M32 25L29 40M45 25V40M58 25L61 40" stroke={STROKE} strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
      {/* Door & kawaii face */}
      <rect x="37" y="54" width="16" height="20" rx="5" fill="#FF9F43" stroke={STROKE} strokeWidth="2.4" />
      <circle cx="49" cy="64" r="1.8" fill={STROKE} />
      <circle cx="33" cy="49" r="2.2" fill={STROKE} />
      <circle cx="57" cy="49" r="2.2" fill={STROKE} />
      <path d="M41 49.5C43 52 47 52 49 49.5" stroke={STROKE} strokeWidth="2.2" strokeLinecap="round" />
      <ellipse cx="31" cy="52" rx="3" ry="1.8" fill="#FF9AA2" opacity="0.7" />
      <ellipse cx="59" cy="52" rx="3" ry="1.8" fill="#FF9AA2" opacity="0.7" />
      {/* Little plant on balcony */}
      <rect x="65" y="61" width="13" height="12" rx="3" fill="#FF9F43" stroke={STROKE} strokeWidth="2.2" />
      <path d="M71.5 61C71.5 55 66 53 64 56C66 59 69 60 71.5 61Z" fill="#9EC084" stroke={STROKE} strokeWidth="2" strokeLinejoin="round" />
      <path d="M71.5 61C71.5 54 77 51 80 54.5C78 58 74.5 60 71.5 61Z" fill="#B7E4C7" stroke={STROKE} strokeWidth="2" strokeLinejoin="round" />
      {/* Kawaii golden key */}
      <g transform="translate(6 49) rotate(-18)">
        <circle cx="10" cy="10" r="7" fill="#FFD166" stroke={STROKE} strokeWidth="2.3" />
        <circle cx="10" cy="10" r="2.4" fill="#FFFDF5" stroke={STROKE} strokeWidth="1.6" />
        <path d="M16.5 10H29M25 10V14M28.5 10V13.5" stroke={STROKE} strokeWidth="2.5" strokeLinecap="round" />
      </g>
    </StickerBase>
  );
}

/** 2. Jubilación: reposera/sillón cómodo con mate humeante y sol sonriente */
export function IconJubilacion({ className = 'w-16 h-16' }: KawaiiIconProps) {
  return (
    <StickerBase className={className} title="Plan de jubilación">
      <circle cx="48" cy="48" r="43" fill="#FFF3B0" stroke={STROKE} strokeWidth="2.8" />
      {/* Smiling sun */}
      <circle cx="67" cy="27" r="11" fill="#FF9F43" stroke={STROKE} strokeWidth="2.5" />
      <path d="M67 11V13M79 15L77.5 16.8M83 27H81M79 39L77.5 37.2M55 15L56.5 16.8" stroke={STROKE} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="63.5" cy="26" r="1.4" fill={STROKE} />
      <circle cx="70.5" cy="26" r="1.4" fill={STROKE} />
      <path d="M64.5 30C66 31.8 68 31.8 69.5 30" stroke={STROKE} strokeWidth="1.8" strokeLinecap="round" />
      {/* Ground grass */}
      <path d="M15 70C28 63 68 63 81 70C74 79 62 84 48 84C34 84 22 79 15 70Z" fill="#B7E4C7" stroke={STROKE} strokeWidth="2.4" />
      {/* Lounge chair */}
      <path d="M24 69L30 57M56 69L52 57" stroke={STROKE} strokeWidth="3" strokeLinecap="round" />
      <path d="M18 46L30 60H60" stroke={STROKE} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 46L30 60H60" stroke="#FF7F50" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {/* Pillow */}
      <ellipse cx="26" cy="48" rx="6" ry="4" transform="rotate(32 26 48)" fill="#FFFDF5" stroke={STROKE} strokeWidth="2" />
      {/* Cozy mate with bombilla & steam */}
      <path d="M67 50C65 47 69 45 67 42M73 50C71 47 75 45 73 42" stroke="#7B583E" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
      <path d="M71 53L76 44" stroke="#C5C6C7" strokeWidth="3" strokeLinecap="round" />
      <path d="M71 53L76 44" stroke={STROKE} strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="69" cy="61" rx="8.5" ry="9" fill="#9EC084" stroke={STROKE} strokeWidth="2.4" />
      <ellipse cx="69" cy="54" rx="7" ry="2.6" fill="#7B583E" stroke={STROKE} strokeWidth="2" />
      <circle cx="66" cy="61" r="1.3" fill={STROKE} />
      <circle cx="72" cy="61" r="1.3" fill={STROKE} />
      <path d="M67.2 64C68.5 65.5 69.5 65.5 70.8 64" stroke={STROKE} strokeWidth="1.6" strokeLinecap="round" />
    </StickerBase>
  );
}

/** 3. Fondo de Emergencia: chanchito alcancía con curita/escudo protector y monedas */
export function IconFondoEmergencia({ className = 'w-16 h-16' }: KawaiiIconProps) {
  return (
    <StickerBase className={className} title="Fondo de emergencia">
      <circle cx="48" cy="48" r="43" fill="#E8F5E9" stroke={STROKE} strokeWidth="2.8" />
      {/* Floating coins */}
      <circle cx="29" cy="24" r="7" fill="#FFD166" stroke={STROKE} strokeWidth="2.3" />
      <text x="29" y="27.5" textAnchor="middle" fill={STROKE} fontSize="8" fontWeight="800" fontFamily="Fredoka, sans-serif">$</text>
      <circle cx="48" cy="18" r="6" fill="#FF9F43" stroke={STROKE} strokeWidth="2.2" />
      {/* Piggy legs */}
      <rect x="27" y="64" width="9" height="10" rx="4" fill="#FFB3BA" stroke={STROKE} strokeWidth="2.4" />
      <rect x="49" y="64" width="9" height="10" rx="4" fill="#FFB3BA" stroke={STROKE} strokeWidth="2.4" />
      {/* Piggy ear & tail */}
      <path d="M27 38L23 27L35 33Z" fill="#FFB3BA" stroke={STROKE} strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M64 49C70 46 72 52 67 54" stroke={STROKE} strokeWidth="2.6" strokeLinecap="round" />
      {/* Piggy body */}
      <ellipse cx="43" cy="51" rx="23" ry="18" fill="#FFCAD4" stroke={STROKE} strokeWidth="2.8" />
      {/* Coin slot */}
      <path d="M38 36H48" stroke={STROKE} strokeWidth="3.2" strokeLinecap="round" />
      {/* Snout */}
      <ellipse cx="22" cy="52" rx="6" ry="5" fill="#FF9AA2" stroke={STROKE} strokeWidth="2.4" />
      <circle cx="20.2" cy="51.8" r="1.2" fill={STROKE} />
      <circle cx="23.8" cy="51.8" r="1.2" fill={STROKE} />
      {/* Happy eyes */}
      <path d="M29 45C30.5 42.5 33 42.5 34.5 45" stroke={STROKE} strokeWidth="2.3" strokeLinecap="round" />
      <ellipse cx="32" cy="49" rx="3" ry="1.8" fill="#FF7F50" opacity="0.45" />
      {/* Protective band-aid on belly */}
      <g transform="translate(38 47) rotate(-25)">
        <rect x="0" y="0" width="14" height="6" rx="3" fill="#FFF3B0" stroke={STROKE} strokeWidth="1.8" />
        <line x1="5" y1="1.5" x2="5" y2="4.5" stroke={STROKE} strokeWidth="1.3" />
        <line x1="9" y1="1.5" x2="9" y2="4.5" stroke={STROKE} strokeWidth="1.3" />
      </g>
      {/* Protective Shield badge */}
      <path d="M68 41L81 46V57C81 65 75.5 71 68 74C60.5 71 55 65 55 57V46L68 41Z" fill="#FFF3B0" stroke={STROKE} strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M68 46L76 49.2V56.8C76 62 72.5 66.2 68 68.5C63.5 66.2 60 62 60 56.8V49.2L68 46Z" fill="#9EC084" stroke={STROKE} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M64.2 57.2L67 60L72.5 53.5" stroke="#FFFDF5" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </StickerBase>
  );
}

/** 4. Viaje: valija con stickers y avioncito de papel */
export function IconViaje({ className = 'w-16 h-16' }: KawaiiIconProps) {
  return (
    <StickerBase className={className} title="Viaje o vacaciones">
      <circle cx="48" cy="48" r="43" fill="#D0E8F2" stroke={STROKE} strokeWidth="2.8" />
      {/* Dashed flight trail */}
      <path d="M18 32C28 19 52 14 70 22" stroke={STROKE} strokeWidth="2" strokeDasharray="3.5 4" strokeLinecap="round" opacity="0.65" />
      {/* Paper plane */}
      <g transform="translate(59 13) rotate(12)">
        <path d="M0 10L21 2L14 19L10 12L0 10Z" fill="#FFFDF5" stroke={STROKE} strokeWidth="2.3" strokeLinejoin="round" />
        <path d="M10 12L21 2" stroke={STROKE} strokeWidth="1.8" strokeLinecap="round" />
      </g>
      {/* Suitcase handle */}
      <path d="M38 35V29C38 26.5 40 24.5 42.5 24.5H53.5C56 24.5 58 26.5 58 29V35" stroke={STROKE} strokeWidth="3.2" strokeLinecap="round" />
      {/* Suitcase wheels */}
      <circle cx="31" cy="74" r="4.5" fill="#7B583E" stroke={STROKE} strokeWidth="2.2" />
      <circle cx="65" cy="74" r="4.5" fill="#7B583E" stroke={STROKE} strokeWidth="2.2" />
      {/* Suitcase body */}
      <rect x="21" y="34" width="54" height="39" rx="10" fill="#FF9F43" stroke={STROKE} strokeWidth="2.8" />
      <rect x="31" y="34" width="5" height="39" fill="#FFF3B0" stroke={STROKE} strokeWidth="2" />
      <rect x="60" y="34" width="5" height="39" fill="#FFF3B0" stroke={STROKE} strokeWidth="2" />
      {/* Cute stickers */}
      <circle cx="48" cy="48" r="6.5" fill="#FFFDF5" stroke={STROKE} strokeWidth="2" />
      <path d="M48 44L49.2 46.5L52 46.8L50 48.7L50.5 51.4L48 50L45.5 51.4L46 48.7L44 46.8L46.8 46.5Z" fill="#FF7F50" />
      <rect x="23" y="54" width="11" height="8" rx="2.5" transform="rotate(-12 23 54)" fill="#B7E4C7" stroke={STROKE} strokeWidth="1.8" />
      {/* Tiny kawaii smile */}
      <circle cx="44" cy="60.5" r="1.7" fill={STROKE} />
      <circle cx="52" cy="60.5" r="1.7" fill={STROKE} />
      <path d="M45.5 63.8C47 65.5 49 65.5 50.5 63.8" stroke={STROKE} strokeWidth="2" strokeLinecap="round" />
    </StickerBase>
  );
}

/** 5. Vivienda: casa con corazón y techo de tejas cálido */
export function IconVivienda({ className = 'w-16 h-16' }: KawaiiIconProps) {
  return (
    <StickerBase className={className} title="Vivienda propia">
      <circle cx="48" cy="48" r="43" fill="#FFF3B0" stroke={STROKE} strokeWidth="2.8" />
      {/* Chimney */}
      <rect x="61" y="21" width="10" height="16" rx="2.5" fill="#D4A373" stroke={STROKE} strokeWidth="2.4" />
      {/* Heart smoke puff */}
      <path d="M68 18C68 15 72 14.5 73 17C74 14.5 78 15 78 18C78 21.5 73 24.5 73 24.5C73 24.5 68 21.5 68 18Z" fill="#FF7F50" stroke={STROKE} strokeWidth="1.8" strokeLinejoin="round" />
      {/* House walls */}
      <path d="M24 46H72V69C72 72.5 69 75 65.5 75H30.5C27 75 24 72.5 24 69V46Z" fill="#FFFDF5" stroke={STROKE} strokeWidth="2.8" strokeLinejoin="round" />
      {/* Warm tile roof */}
      <path d="M16 48L48 20L80 48C81.8 49.6 80.7 52.5 78.3 52.5H17.7C15.3 52.5 14.2 49.6 16 48Z" fill="#FF7F50" stroke={STROKE} strokeWidth="2.8" strokeLinejoin="round" />
      {/* Heart emblem on roof */}
      <path d="M43 38.5C43 35.5 47 34.5 48 37.5C49 34.5 53 35.5 53 38.5C53 42.5 48 45.5 48 45.5C48 45.5 43 42.5 43 38.5Z" fill="#FFF3B0" stroke={STROKE} strokeWidth="2.1" strokeLinejoin="round" />
      {/* Windows */}
      <rect x="30" y="57" width="11" height="10" rx="3" fill="#D0E8F2" stroke={STROKE} strokeWidth="2.2" />
      <rect x="55" y="57" width="11" height="10" rx="3" fill="#D0E8F2" stroke={STROKE} strokeWidth="2.2" />
      {/* Cute door */}
      <path d="M43 75V62C43 59.2 45.2 57 48 57C50.8 57 53 59.2 53 62V75Z" fill="#FF9F43" stroke={STROKE} strokeWidth="2.3" />
      <circle cx="50.2" cy="66.5" r="1.4" fill={STROKE} />
    </StickerBase>
  );
}

/** 6. Meta personalizada: diana con flecha y estrella fugaz kawaii */
export function IconMetaCustom({ className = 'w-16 h-16' }: KawaiiIconProps) {
  return (
    <StickerBase className={className} title="Meta personalizada">
      <circle cx="48" cy="48" r="43" fill="#FCE7F3" stroke={STROKE} strokeWidth="2.8" />
      {/* Target rings */}
      <circle cx="46" cy="51" r="26" fill="#FF7F50" stroke={STROKE} strokeWidth="2.8" />
      <circle cx="46" cy="51" r="19" fill="#FFFDF5" stroke={STROKE} strokeWidth="2.4" />
      <circle cx="46" cy="51" r="12" fill="#FF9F43" stroke={STROKE} strokeWidth="2.4" />
      {/* Bullseye kawaii face */}
      <circle cx="42.5" cy="49.5" r="1.8" fill={STROKE} />
      <circle cx="49.5" cy="49.5" r="1.8" fill={STROKE} />
      <path d="M43.5 54C45 55.8 47 55.8 48.5 54" stroke={STROKE} strokeWidth="2" strokeLinecap="round" />
      {/* Arrow */}
      <line x1="48" y1="49" x2="73" y2="24" stroke={STROKE} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M68 29L68 20L76 21M68 29L77 29L76 21" fill="#FFF3B0" stroke={STROKE} strokeWidth="2" strokeLinejoin="round" />
      {/* Shooting star sparkle */}
      <path d="M22 21L24.2 26.5L30 27L25.5 30.8L27 36.5L22 33.4L17 36.5L18.5 30.8L14 27L19.8 26.5Z" fill="#FFD166" stroke={STROKE} strokeWidth="2" strokeLinejoin="round" />
    </StickerBase>
  );
}

/** 7. AvatarClaraProyeccion: Clara con lentes, libreta y gráfico ascendente sonriendo */
export function AvatarClaraProyeccion({ className = 'w-20 h-20' }: KawaiiIconProps) {
  return (
    <StickerBase className={className} title="Clara, tu asesora financiera">
      <circle cx="48" cy="48" r="43" fill="#FFF3B0" stroke={STROKE} strokeWidth="3" />
      {/* Rising mini chart behind */}
      <path d="M16 40L28 31L38 35L52 21" stroke="#9EC084" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M46 21H52V27" stroke="#9EC084" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Sparkles */}
      <path d="M74 22L75.6 25.8L79.5 26.2L76.5 28.8L77.4 32.8L74 30.7L70.6 32.8L71.5 28.8L68.5 26.2L72.4 25.8Z" fill="#FF9F43" stroke={STROKE} strokeWidth="1.6" strokeLinejoin="round" />
      {/* Hair back */}
      <path d="M27 45C27 29 36 22 48 22C60 22 69 29 69 45V61C69 65 65 67 61 67H35C31 67 27 65 27 61V45Z" fill="#6F4E37" stroke={STROKE} strokeWidth="2.8" />
      {/* Shoulders sweater */}
      <path d="M25 81C27 69 36 63 48 63C60 63 69 69 71 81" fill="#FF7F50" stroke={STROKE} strokeWidth="2.8" strokeLinecap="round" />
      <path d="M41 64C44 68 52 68 55 64" stroke="#FFFDF5" strokeWidth="3" strokeLinecap="round" />
      {/* Face */}
      <ellipse cx="48" cy="45" rx="16.5" ry="17.5" fill="#FDE2C8" stroke={STROKE} strokeWidth="2.6" />
      {/* Bangs */}
      <path d="M31 41C34 31 43 26 53 28C60 29.5 64 35 65 42C61 36 53 34 45 36C39 37.5 34 39 31 41Z" fill="#6F4E37" stroke={STROKE} strokeWidth="2.3" strokeLinejoin="round" />
      {/* Glasses */}
      <circle cx="41.5" cy="46.5" r="5.5" fill="#FFFDF5" fillOpacity="0.6" stroke={STROKE} strokeWidth="2.2" />
      <circle cx="54.5" cy="46.5" r="5.5" fill="#FFFDF5" fillOpacity="0.6" stroke={STROKE} strokeWidth="2.2" />
      <path d="M47 46.5H49" stroke={STROKE} strokeWidth="2.2" strokeLinecap="round" />
      {/* Eyes & cheeks */}
      <circle cx="41.5" cy="46.5" r="1.8" fill={STROKE} />
      <circle cx="54.5" cy="46.5" r="1.8" fill={STROKE} />
      <ellipse cx="36" cy="52" rx="2.8" ry="1.6" fill="#FF9AA2" opacity="0.7" />
      <ellipse cx="60" cy="52" rx="2.8" ry="1.6" fill="#FF9AA2" opacity="0.7" />
      {/* Warm smile */}
      <path d="M44 53.5C46 56 50 56 52 53.5" stroke={STROKE} strokeWidth="2.2" strokeLinecap="round" />
      {/* Cute notebook held in front */}
      <rect x="52" y="62" width="22" height="22" rx="4" transform="rotate(-8 52 62)" fill="#FFFDF5" stroke={STROKE} strokeWidth="2.5" />
      <path d="M57 74L61 70L65 72L70 66" stroke="#FF9F43" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="70" cy="66" r="2" fill="#FF7F50" />
    </StickerBase>
  );
}

/** Nav & section header emblem: brújula + gráfico kawaii ascendente */
export function IconProyeccion({ className = 'w-14 h-14' }: KawaiiIconProps) {
  return (
    <StickerBase className={className} title="Proyección financiera">
      <circle cx="48" cy="48" r="43" fill="#FFF3B0" stroke={STROKE} strokeWidth="2.8" />
      {/* Bars */}
      <rect x="22" y="54" width="11" height="19" rx="4" fill="#B7E4C7" stroke={STROKE} strokeWidth="2.5" />
      <rect x="38" y="44" width="11" height="29" rx="4" fill="#FF9F43" stroke={STROKE} strokeWidth="2.5" />
      <rect x="54" y="33" width="11" height="40" rx="4" fill="#FF7F50" stroke={STROKE} strokeWidth="2.5" />
      {/* Rising arrow */}
      <path d="M22 44C32 39 43 32 62 21" stroke={STROKE} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M54 20L64 19L61 29" fill="#FFD166" stroke={STROKE} strokeWidth="2.4" strokeLinejoin="round" />
      {/* Sparkle star */}
      <path d="M74 34L75.5 38L79.5 38.5L76.5 41L77.5 45L74 42.8L70.5 45L71.5 41L68.5 38.5L72.5 38Z" fill="#FFD166" stroke={STROKE} strokeWidth="1.8" strokeLinejoin="round" />
      {/* Kawaii smile on middle bar */}
      <circle cx="41.5" cy="54" r="1.3" fill={STROKE} />
      <circle cx="45.5" cy="54" r="1.3" fill={STROKE} />
      <path d="M41.8 57C43 58.3 44 58.3 45.2 57" stroke={STROKE} strokeWidth="1.7" strokeLinecap="round" />
    </StickerBase>
  );
}

export const PROYECCION_ICON_OPTIONS: {
  key: ProjectionIconKey;
  label: string;
}[] = [
  { key: 'monoambiente', label: 'Monoambiente' },
  { key: 'jubilacion', label: 'Jubilación' },
  { key: 'fondo_emergencia', label: 'Emergencia' },
  { key: 'viaje', label: 'Viaje' },
  { key: 'vivienda', label: 'Vivienda' },
  { key: 'meta_custom', label: 'Meta libre' },
];

export function ProyeccionGoalIcon({
  iconKey,
  className = 'w-16 h-16',
}: {
  iconKey: ProjectionIconKey;
  className?: string;
}) {
  switch (iconKey) {
    case 'monoambiente':
      return <IconMonoambiente className={className} />;
    case 'jubilacion':
      return <IconJubilacion className={className} />;
    case 'fondo_emergencia':
      return <IconFondoEmergencia className={className} />;
    case 'viaje':
      return <IconViaje className={className} />;
    case 'vivienda':
      return <IconVivienda className={className} />;
    case 'meta_custom':
    default:
      return <IconMetaCustom className={className} />;
  }
}
