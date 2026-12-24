import { useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Footer } from '@/components/Footer';
import { Navbar } from '@/components/Navbar';
import { Sidebar } from '@/components/Sidebar';
import { About } from '@/pages/About';
import { CompressPDF } from '@/pages/CompressPDF';
import { FAQ } from '@/pages/FAQ';
import { Features } from '@/pages/Features';
import { FlattenPDF } from '@/pages/FlattenPDF';
import { GettingStarted } from '@/pages/GettingStarted';
import { History } from '@/pages/History';
import { Home } from '@/pages/Home';
import { Installation } from '@/pages/Installation';
import { MergePDF } from '@/pages/MergePDF';
import { Metadata } from '@/pages/Metadata';
import { OrganizePDF } from '@/pages/OrganizePDF';
import { PrivacySecurity } from '@/pages/PrivacySecurity';
import { RedactPDF } from '@/pages/RedactPDF';
import { SplitPDF } from '@/pages/SplitPDF';
import { Troubleshooting } from '@/pages/Troubleshooting';
import { Workspace } from '@/pages/Workspace';

function ScrollToTopOnRoute() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function DocsShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const isHome = location.pathname === '/';

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--docs-bg)] text-[var(--docs-text)]">
      <Navbar
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
      />

      {isHome ? (
        <>
          <div className="lg:hidden">
            <Sidebar
              mobileOpen={mobileMenuOpen}
              onCloseMobile={() => setMobileMenuOpen(false)}
            />
          </div>
          <main className="flex-1">
            <Home />
          </main>
        </>
      ) : (
        <div className="mx-auto flex w-full max-w-7xl flex-1">
          <Sidebar
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
          />
          <main className="min-w-0 flex-1">
            <Routes>
              <Route path="/getting-started" element={<GettingStarted />} />
              <Route path="/installation" element={<Installation />} />
              <Route path="/features" element={<Features />} />
              <Route path="/features/merge" element={<MergePDF />} />
              <Route path="/features/split" element={<SplitPDF />} />
              <Route path="/features/organize" element={<OrganizePDF />} />
              <Route path="/features/redact" element={<RedactPDF />} />
              <Route path="/features/compress" element={<CompressPDF />} />
              <Route path="/features/metadata" element={<Metadata />} />
              <Route path="/features/workspace" element={<Workspace />} />
              <Route path="/features/flatten" element={<FlattenPDF />} />
              <Route path="/features/history" element={<History />} />
              <Route path="/privacy-security" element={<PrivacySecurity />} />
              <Route path="/troubleshooting" element={<Troubleshooting />} />
              <Route path="/faq" element={<FAQ />} />
              <Route path="/about" element={<About />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      )}

      <Footer />
    </div>
  );
}

export function App() {
  return (
    <HashRouter>
      <ScrollToTopOnRoute />
      <DocsShell />
    </HashRouter>
  );
}

export default App;
