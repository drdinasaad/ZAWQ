import React from 'react';
import { Product, ProductStatus } from '../types';
import { TasteDNAProfile } from '../services/tasteDnaService';
import { SkinScentDNAJourney, BeautyDNAStep } from './SkinScentDNAJourney';

interface TasteDNAOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialProfile: TasteDNAProfile;
  onSaveProfile: (updated: TasteDNAProfile) => void;
  onAutoSaveProfile?: (updated: TasteDNAProfile) => void;
  onSkipProfile?: (updated: TasteDNAProfile) => void;
  onResetTasteDNA?: () => void;
  onExploreMatches?: (path: 'matches' | 'budget') => void;
  initialStep?: BeautyDNAStep;
  products: Product[];
  userRanks?: Record<string, ProductStatus>;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const TasteDNAOnboardingModal: React.FC<TasteDNAOnboardingModalProps> = ({
  isOpen,
  onClose,
  initialProfile,
  onSaveProfile,
  onAutoSaveProfile,
  onSkipProfile,
  onResetTasteDNA,
  onExploreMatches,
  initialStep,
  products,
  userRanks = {},
  language,
  theme,
}) => {
  const defaultStep: BeautyDNAStep =
    initialStep ?? (initialProfile.onboardingCompleted ? 2 : 1);

  return (
    <SkinScentDNAJourney
      isOpen={isOpen}
      initialStep={defaultStep}
      onClose={onClose}
      profile={initialProfile}
      products={products}
      userRanks={userRanks}
      onAutoSaveProfile={(updated) => {
        if (onAutoSaveProfile) {
          onAutoSaveProfile(updated);
        }
      }}
      onCompleteProfile={(updated) => {
        onSaveProfile(updated);
      }}
      onSkipJourney={(updated) => {
        if (onSkipProfile) {
          onSkipProfile(updated);
        } else if (onAutoSaveProfile) {
          onAutoSaveProfile(updated);
        } else {
          onSaveProfile(updated);
        }
      }}
      onResetProfile={onResetTasteDNA}
      onExploreMatches={onExploreMatches}
      language={language}
      theme={theme}
    />
  );
};
