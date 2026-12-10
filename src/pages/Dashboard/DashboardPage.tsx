import React, { useMemo } from 'react';
import { QuickActionsGrid } from '@/src/components/dashboard/QuickActionsGrid';
import { RecentDocumentsSection } from '@/src/components/dashboard/RecentDocumentsSection';
import { StatsGrid } from '@/src/components/dashboard/StatsGrid';
import { WelcomeBanner } from '@/src/components/dashboard/WelcomeBanner';
import { DocumentDropzone } from '@/src/components/document/DocumentDropzone';
import { computeDashboardStats, useDocumentsStore } from '@/src/stores';

export const DashboardPage: React.FC = () => {
  const documents = useDocumentsStore((s) => s.documents);
  const stats = useMemo(() => computeDashboardStats(documents), [documents]);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <WelcomeBanner />
      <StatsGrid stats={stats} />
      <DocumentDropzone
        compact
        title="Import PDF Documents"
        subtitle="Drag and drop one or multiple PDF files here, or use Browse Files to open them locally."
        openInViewer
      />
      <QuickActionsGrid />
      <RecentDocumentsSection />
    </div>
  );
};
