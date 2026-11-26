import React, { useState, useEffect } from 'react';
import { Sparkles } from 'lucide-react';

interface AvatarWithFallbackProps {
  src?: string | null;
  name: string;
  sizeClass?: string;
  className?: string;
  onClick?: (e: React.MouseEvent) => void;
}

function getInitials(name: string): string {
  const clean = (name || 'Z').trim();
  if (!clean) return 'Z';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export const AvatarWithFallback: React.FC<AvatarWithFallbackProps> = ({
  src,
  name,
  sizeClass = 'w-10 h-10',
  className = '',
  onClick,
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const showImage = Boolean(src && src.trim() && !hasError);

  if (showImage) {
    return (
      <img
        src={src!}
        alt={name}
        onClick={onClick}
        onError={() => setHasError(true)}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover shrink-0 bg-[#EFEAE0] ${className}`}
      />
    );
  }

  return (
    <div
      onClick={onClick}
      aria-label={name}
      className={`${sizeClass} rounded-full shrink-0 bg-[#0A1128] text-[#D4AF37] border border-[#D4AF37]/50 flex items-center justify-center font-bold text-xs select-none ${className}`}
    >
      {getInitials(name)}
    </div>
  );
};

interface MediaWithFallbackProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  objectFit?: 'cover' | 'contain';
}

export const MediaWithFallback: React.FC<MediaWithFallbackProps> = ({
  src,
  alt,
  className = '',
  fallbackClassName = '',
  objectFit = 'cover',
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (src && src.trim() && !hasError) {
    return (
      <img
        src={src}
        alt={alt}
        onError={() => setHasError(true)}
        referrerPolicy="no-referrer"
        className={`${objectFit === 'contain' ? 'object-contain' : 'object-cover'} ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={alt}
      className={`flex flex-col items-center justify-center bg-[#EFEAE0] text-[#8C6D1F] ${className} ${fallbackClassName}`}
    >
      <Sparkles className="w-5 h-5 opacity-75" />
    </div>
  );
};
