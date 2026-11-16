import React, { useMemo } from 'react';
import { Product, ProductStatus } from '../types';
import { TasteDNAProfile, synthesizeDNAInsights } from '../services/tasteDnaService';
import { SkinScentDNAJourney, BeautyDNAStep } from './SkinScentDNAJourney';

interface ScentSkinDNAProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  tasteDna: TasteDNAProfile;
  onEditTasteDNA: () => void;
  onResetTasteDNA: () => void;
  onSaveProfile?: (updated: TasteDNAProfile) => void;
  onAutoSaveProfile?: (updated: TasteDNAProfile) => void;
  onExploreMatches?: (path: 'matches' | 'budget') => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const ScentSkinDNAProfileModal: React.FC<ScentSkinDNAProfileModalProps> = ({
  isOpen,
  onClose,
  products,
  userRanks,
  tasteDna,
  onEditTasteDNA,
  onResetTasteDNA,
  onSaveProfile,
  onAutoSaveProfile,
  onExploreMatches,
  language,
  theme,
}) => {
  const insights = useMemo(
    () => synthesizeDNAInsights(products, userRanks, tasteDna),
    [products, userRanks, tasteDna]
  );

  // Returning users with saved DNA data or signals land directly on Results (Step 5);
  // first-time users without DNA data begin calmly on Introduction (Step 1).
  const startStep: BeautyDNAStep =
    tasteDna.onboardingCompleted || insights.hasData ? 5 : 1;

  return (
    <SkinScentDNAJourney
      isOpen={isOpen}
      initialStep={startStep}
      onClose={onClose}
      profile={tasteDna}
      products={products}
      userRanks={userRanks}
      onAutoSaveProfile={(updated) => {
        if (onAutoSaveProfile) {
          onAutoSaveProfile(updated);
        }
      }}
      onCompleteProfile={(updated) => {
        if (onSaveProfile) {
          onSaveProfile(updated);
        } else {
          onEditTasteDNA();
        }
      }}
      onSkipJourney={(updated) => {
        if (onAutoSaveProfile) {
          onAutoSaveProfile(updated);
        }
      }}
      onResetProfile={onResetTasteDNA}
      onExploreMatches={onExploreMatches}
      language={language}
      theme={theme}
    />
  );
};
