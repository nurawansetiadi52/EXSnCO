import React from 'react';

interface SchoolLogoProps {
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'default' | 'print';
}

const SIZE_CLASSES: Record<NonNullable<SchoolLogoProps['size']>, string> = {
  xs: 'w-7 h-7',
  sm: 'w-9 h-9',
  md: 'w-11 h-11',
  lg: 'w-14 h-14',
  xl: 'w-16 h-16',
};

export const SchoolLogo: React.FC<SchoolLogoProps> = ({
  className = '',
  size = 'md',
}) => {
  return (
    <img
      src="/assets/aistudio/LOGO_ALADZKIYA_E-RAPOR_aadb6d05.png"
      alt="Logo Sekolah SD Muhammadiyah Bilingual Fullday School (MBF) Al Adzkiya"
      className={`${SIZE_CLASSES[size]} shrink-0 object-contain rounded-full ${className}`}
    />
  );
};
