import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { INITIAL_PRODUCTS } from '../src/data/products.ts';
import { NotificationsPopover } from '../src/components/NotificationsPopover.tsx';
import { CompareFloatingBar } from '../src/components/CompareFloatingBar.tsx';
import { AddToShelfModal } from '../src/components/AddToShelfModal.tsx';
import { EcoPointsModal } from '../src/components/EcoPointsModal.tsx';
import { PartnerWithZawq } from '../src/components/PartnerWithZawq.tsx';
import { FirebaseSyncModal } from '../src/admin/FirebaseSyncModal.tsx';
import { Header } from '../src/components/Header.tsx';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('Mobile Horizontal Overflow & Responsive Layout Audit', () => {
  it('never masks horizontal overflow globally on html or body in index.css or index.html', () => {
    const indexCss = readProjectFile('src/index.css');
    const indexHtml = readProjectFile('index.html');

    // Verify neither file applies overflow-x: hidden / overflow-x-hidden to html or body
    assert.equal(/html\s*\{[^}]*overflow-x\s*:\s*hidden/i.test(indexCss), false);
    assert.equal(/body\s*\{[^}]*overflow-x\s*:\s*hidden/i.test(indexCss), false);
    assert.equal(/<html[^>]*overflow-x-hidden/i.test(indexHtml), false);
    assert.equal(/<body[^>]*overflow-x-hidden/i.test(indexHtml), false);
  });

  it('bounds main app shell, header, and bottom nav cleanly at narrow viewports', () => {
    const appSource = readProjectFile('src/App.tsx');
    const headerSource = readProjectFile('src/components/Header.tsx');
    const bottomNavSource = readProjectFile('src/components/MobileBottomNav.tsx');

    assert.ok(appSource.includes('<main className="flex-1 min-w-0 w-full">'));
    assert.ok(appSource.includes('overflow-x-auto pb-3 mb-3 no-scrollbar w-full max-w-full min-w-0'));
    assert.ok(headerSource.includes('px-2 min-[360px]:px-3 sm:px-5 lg:px-8'));
    assert.ok(headerSource.includes('gap-1 min-[360px]:gap-2 sm:gap-3 lg:gap-5'));
    assert.ok(bottomNavSource.includes('start-0 end-0'));
    assert.ok(bottomNavSource.includes('-end-1.5'));
  });

  it('constrains Recharts container in LTR and grid tracks in TrendingNowSection', () => {
    const trendingSource = readProjectFile('src/components/TrendingNowSection.tsx');

    assert.ok(trendingSource.includes('min-w-0'));
    assert.ok(trendingSource.includes('dir="ltr"'));
    assert.ok(trendingSource.includes('<BarChart'));
    assert.ok(trendingSource.includes('width={76}'));
    assert.ok(trendingSource.includes('fontSize: 10'));
  });

  it('bounds Quick Swipe cards and bottom tray in RankBoard and supports RTL arrow flipping', () => {
    const rankBoardSource = readProjectFile('src/components/RankBoard.tsx');

    assert.equal(rankBoardSource.includes('w-[240px]'), false);
    assert.ok(rankBoardSource.includes('max-w-[204px]'));
    assert.ok(rankBoardSource.includes('start-0 end-0'));
    assert.ok(rankBoardSource.includes("language === 'ar' ? 'rotate-180' : ''"));
  });

  it('uses viewport-bounded toast, notifications popover, compare bar, and product detail modal controls', () => {
    const toastSource = readProjectFile('src/components/Toast.tsx');
    const notificationsSource = readProjectFile('src/components/NotificationsPopover.tsx');
    const detailModalSource = readProjectFile('src/components/ProductDetailModal.tsx');
    const authModalSource = readProjectFile('src/components/AuthModal.tsx');

    assert.ok(toastSource.includes('w-[calc(100vw-2rem)] sm:w-auto max-w-sm'));
    assert.ok(toastSource.includes('end-4 md:end-8'));
    assert.ok(notificationsSource.includes('w-[calc(100vw-2rem)] sm:w-96 max-w-sm'));
    assert.ok(notificationsSource.includes('end-4 sm:end-12'));

    assert.ok(detailModalSource.includes('grid-cols-2 min-[360px]:grid-cols-3 sm:grid-cols-5'));
    assert.ok(detailModalSource.includes('start-0 end-0'));
    assert.ok(detailModalSource.includes('flex-1 min-w-0'));

    assert.ok(authModalSource.includes('p-4 min-[360px]:p-6'));
    assert.ok(authModalSource.includes('flex-wrap items-center justify-between gap-2'));
  });

  it('uses RTL-safe logical positioning in LibraryView and shrink-0 pills in PublicLibraryView', () => {
    const librarySource = readProjectFile('src/components/LibraryView.tsx');
    const publicLibrarySource = readProjectFile('src/components/PublicLibraryView.tsx');

    assert.equal(librarySource.includes('top-3 left-3'), false);
    assert.ok(librarySource.includes('top-3 start-3'));
    assert.ok(librarySource.includes('ps-9 pe-3'));

    // Every filter pill button in PublicLibraryView filter bar keeps shrink-0 without squishing
    const filterButtons = publicLibrarySource.match(/whitespace-nowrap shrink-0 font-arabic/g) || [];
    assert.ok(filterButtons.length >= 6, 'Expected shrink-0 on all PublicLibraryView filter buttons');
    assert.ok(publicLibrarySource.includes("setActiveFilter('recommend')"));
  });

  it('constrains social feed/community inputs, tabs, and selects on mobile viewports', () => {
    const feedSource = readProjectFile('src/components/CommunityFeed.tsx');
    const postCardSource = readProjectFile('src/components/social/SocialPostCard.tsx');
    const profileViewSource = readProjectFile('src/components/social/SocialMemberProfileView.tsx');
    const communitiesSource = readProjectFile('src/components/social/SocialCommunitiesView.tsx');
    const modalsSource = readProjectFile('src/components/social/SocialModals.tsx');

    assert.ok(feedSource.includes('max-w-full overflow-x-auto no-scrollbar'));
    assert.ok(feedSource.includes('flex-1 min-w-0'));
    assert.ok(postCardSource.includes('flex-1 min-w-0'));
    assert.ok(profileViewSource.includes('overflow-x-auto no-scrollbar max-w-full'));
    assert.ok(communitiesSource.includes('overflow-x-auto no-scrollbar max-w-full'));
    assert.ok(modalsSource.includes('max-w-full min-w-0'));
  });

  it('provides scrollable mobile Admin navigation and bounded FirebaseSyncModal CLI container', () => {
    const adminSource = readProjectFile('src/admin/AdminDashboard.tsx');
    const syncSource = readProjectFile('src/admin/FirebaseSyncModal.tsx');

    assert.ok(adminSource.includes('aria-label="Admin Navigation"'));
    assert.ok(adminSource.includes('md:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full'));
    assert.ok(adminSource.includes('end-4 sm:end-5 z-50 max-w-[calc(100vw-2rem)]'));

    assert.ok(syncSource.includes('overflow-x-auto no-scrollbar max-w-full'));
    assert.ok(syncSource.includes('min-w-0 flex-1 overflow-x-auto whitespace-nowrap no-scrollbar'));
  });

  it('renders mobile-hardened UI components cleanly in both LTR (en) and RTL (ar) without runtime errors', () => {
    const sampleProducts = INITIAL_PRODUCTS.slice(0, 2);
    const mockProfile = {
      name: 'Nour Hassan',
      email: 'nour@example.com',
      points: 650,
      isGuest: false,
      joinedDate: '2026-01-01',
      redeemedVouchers: [],
    };

    const notifAr = renderToStaticMarkup(
      React.createElement(NotificationsPopover, {
        isOpen: true,
        onClose: () => {},
        onSelectNotification: () => {},
        language: 'ar',
        theme: 'dark',
      })
    );
    assert.ok(notifAr.includes('w-[calc(100vw-2rem)]'));
    assert.ok(notifAr.includes('text-start'));

    const compareEn = renderToStaticMarkup(
      React.createElement(CompareFloatingBar, {
        selectedProducts: sampleProducts,
        onOpenCompare: () => {},
        onClear: () => {},
        onRemoveProduct: () => {},
        language: 'en',
      })
    );
    assert.ok(compareEn.includes('w-[calc(100%-1.5rem)] max-w-lg'));
    assert.ok(compareEn.includes('-end-1'));

    const shelfAr = renderToStaticMarkup(
      React.createElement(AddToShelfModal, {
        isOpen: true,
        onClose: () => {},
        product: sampleProducts[0],
        shelves: [
          {
            id: 'shelf-1',
            name: 'روتين المساء الطويل جداً لاختبار القص على الشاشات الصغيرة',
            description: 'desc',
            coverImage: sampleProducts[0].imageUrl,
            productIds: [sampleProducts[0].id],
            createdAt: 'May 2026',
          },
        ],
        language: 'ar',
        theme: 'light',
        onShelfUpdated: () => {},
      })
    );
    assert.ok(shelfAr.includes('pe-8'));
    assert.ok(shelfAr.includes('truncate'));

    const ecoAr = renderToStaticMarkup(
      React.createElement(EcoPointsModal, {
        isOpen: true,
        onClose: () => {},
        userProfile: mockProfile,
        onRedeemPoints: () => {},
        language: 'ar',
        theme: 'dark',
      })
    );
    assert.ok(ecoAr.includes('flex-wrap sm:flex-nowrap'));

    const partnerAr = renderToStaticMarkup(
      React.createElement(PartnerWithZawq, {
        language: 'ar',
        theme: 'light',
        onNavigateHome: () => {},
      })
    );
    assert.ok(partnerAr.includes('rotate-180'));
    assert.ok(partnerAr.includes('text-start'));

    const syncHtml = renderToStaticMarkup(
      React.createElement(FirebaseSyncModal, {
        isOpen: true,
        onClose: () => {},
        onSuccess: () => {},
      })
    );
    assert.ok(syncHtml.includes('overflow-x-auto no-scrollbar max-w-full'));
  });

  it('displays only Sign In (and hides Profile button) in Header when logged out, preserving Profile button for authenticated users', () => {
    const baseProps = {
      currentTab: 'home' as const,
      onTabChange: () => {},
      searchQuery: '',
      onSearchChange: () => {},
      isFilterOpen: false,
      onToggleFilter: () => {},
      onToggleLanguage: () => {},
      theme: 'light' as const,
      onToggleTheme: () => {},
      onOpenProfile: () => {},
      onOpenAIAgent: () => {},
      onOpenAuth: () => {},
    };

    const loggedOutEn = renderToStaticMarkup(
      React.createElement(Header, {
        ...baseProps,
        language: 'en',
        isAuthenticated: false,
      })
    );
    assert.ok(loggedOutEn.includes('Sign In'));
    assert.equal(loggedOutEn.includes('Profile &amp; Settings'), false);

    const loggedOutAr = renderToStaticMarkup(
      React.createElement(Header, {
        ...baseProps,
        language: 'ar',
        isAuthenticated: false,
      })
    );
    assert.ok(loggedOutAr.includes('دخول'));
    assert.equal(loggedOutAr.includes('الملف الشخصي والإعدادات'), false);

    const loggedInEn = renderToStaticMarkup(
      React.createElement(Header, {
        ...baseProps,
        language: 'en',
        isAuthenticated: true,
        userName: 'Nour',
      })
    );
    assert.equal(loggedInEn.includes('Sign In'), false);
    assert.ok(loggedInEn.includes('Profile &amp; Settings'));
    assert.ok(loggedInEn.includes('title="Nour"'));
  });
});
