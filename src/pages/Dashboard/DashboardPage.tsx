import React from 'react';
import { QuickActionsGrid } from '@/src/components/dashboard/QuickActionsGrid';
import { RecentDocumentsSection } from '@/src/components/dashboard/RecentDocumentsSection';
import { StatsGrid } from '@/src/components/dashboard/StatsGrid';
import { WelcomeBanner } from '@/src/components/dashboard/WelcomeBanner';
import { useDocumentsStore } from '@/src/stores';

export const DashboardPage: React.FC = () => {
  const stats = useDocumentsStore((s) => s.stats);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <WelcomeBanner />
      <StatsGrid stats={stats} />
      <QuickActionsGrid />
      <RecentDocumentsSection />
    </div>
  );
};
