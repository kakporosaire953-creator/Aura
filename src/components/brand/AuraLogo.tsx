import React from 'react';

/**
 * Le logo officiel d'Aura — l'asset fourni, jamais redessiné,
 * recoloré ni déformé. Seul un halo peut être animé AUTOUR.
 */
type Taille = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const TAILLES: Record<Taille, { symbole: number; police: string }> = {
  xs: { symbole: 28, police: '1.05rem' },
  sm: { symbole: 38, police: '1.45rem' },
  md: { symbole: 52, police: '1.95rem' },
  lg: { symbole: 76, police: '2.6rem' },
  xl: { symbole: 132, police: '4.2rem' },
};

interface AuraLogoProps {
  taille?: Taille;
  variante?: 'complet' | 'symbole';
  avecHalo?: boolean;
  surFondSombre?: boolean;
  className?: string;
}

export const AuraLogo: React.FC<AuraLogoProps> = ({
  taille = 'sm',
  variante = 'complet',
  avecHalo = false,
  surFondSombre = false,
  className = '',
}) => {
  const cfg = TAILLES[taille];
  return (
    <span
      className={className}
      style={{ display: 'inline-flex', alignItems: 'center', gap: `${cfg.symbole * 0.32}px` }}
    >
      <span
        style={{
          position: 'relative',
          width: cfg.symbole,
          height: cfg.symbole,
          flexShrink: 0,
          borderRadius: '24%',
          overflow: 'hidden',
          background: '#F8F7F1',
          // Plus de halo doré : un simple filet d'ombre. La marque reste
          // reconnaissable, elle ne brille plus.
          boxShadow: avecHalo
            ? '0 0 0 1px rgba(19, 27, 22, 0.12), 0 14px 34px -22px rgba(19, 27, 22, 0.45)'
            : '0 0 0 1px rgba(19, 27, 22, 0.1), 0 8px 20px -16px rgba(19, 27, 22, 0.35)',
        }}
      >
        <img
          src="/assets/aura-symbol.svg"
          alt="Logo AURA — trois rubans verts, dorés et orange tissés en flamme"
          width={cfg.symbole}
          height={cfg.symbole}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
            // Le fichier officiel n'est pas retouché : c'est l'affichage qui
            // est éteint (moins de brillance, couleurs légèrement sourdes).
            filter: 'saturate(0.7) brightness(0.88) contrast(0.9)',
          }}
        />
      </span>
      {variante === 'complet' && (
        <span
          style={{
            fontFamily: "'Fraunces', serif",
            fontSize: cfg.police,
            fontWeight: 520,
            letterSpacing: '-0.02em',
            lineHeight: 1,
            color: surFondSombre ? '#FFFDF8' : 'var(--encre)',
            paddingBottom: '0.06em',
          }}
        >
          Aura
        </span>
      )}
    </span>
  );
};
