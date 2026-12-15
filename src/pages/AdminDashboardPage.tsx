import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  PanelTop,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
  AlertCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { SeoHeadSync } from '../components/SeoHeadSync';
import { GoogleTranslator } from '../components/GoogleTranslator';
import { ThemeToggle } from '../components/ThemeToggle';
import { AdminBookingsPanel } from '../components/admin/AdminBookingsPanel';
import {
  AdminGalleryEditor,
  AdminOffersEditor,
  AdminPodcastsEditor,
  AdminServicesEditor,
  AdminTeamTestimonialsEditor,
} from '../components/admin/AdminCatalogEditors';
import { AdminMediaLibrary } from '../components/admin/AdminMediaLibrary';
import { AdminSettingsAndUsers } from '../components/admin/AdminSettingsAndUsers';
import { AdminShopPanel } from '../components/admin/AdminShopPanel';
import {
  AdminAboutSocialEditor,
  AdminHeaderNavEditor,
  AdminHeroCarouselEditor,
  AdminInquiriesFooterPanel,
} from '../components/admin/AdminSiteEditors';
import { useCms } from '../context/CmsContext';
import { formatTimestamp } from '../lib/validation';

type AdminTab =
  | 'overview'
  | 'bookings'
  | 'shop'
  | 'media'
  | 'header'
  | 'hero'
  | 'about'
  | 'services'
  | 'podcasts'
  | 'offers'
  | 'gallery'
  | 'team'
  | 'inquiries'
  | 'settings';

const NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'bookings', label: 'Bookings', icon: CalendarCheck },
  { id: 'shop', label: 'Equipment Shop', icon: ShoppingBag },
  { id: 'media', label: 'Media Library', icon: FolderOpen },
  { id: 'header', label: 'Header & Nav', icon: PanelTop },
  { id: 'hero', label: 'Hero Carousel', icon: SlidersHorizontal },
  { id: 'about', label: 'About & Social', icon: FileText },
  { id: 'services', label: 'Services', icon: Briefcase },
  { id: 'podcasts', label: 'Podcasts (YouTube)', icon: Mic },
  { id: 'offers', label: 'Offers & Deals', icon: Sparkles },
  { id: 'gallery', label: 'Gallery', icon: ImageIcon },
  { id: 'team', label: 'Team & Reviews', icon: Users },
  { id: 'inquiries', label: 'Inquiries & Footer', icon: MessageSquare },
  { id: 'settings', label: 'Settings, SEO & Admins', icon: Settings },
];

export function AdminDashboardPage() {
  const {
    authReady,
    user,
    isAdmin,
    adminRole,
    adminCheckPending,
    cmsError,
    settings,
    bookings,
    productOrders,
    offers,
    mediaAssets,
    contactMessages,
    ensureAdminAuth,
    signInWithGoogle,
    logoutAdmin,
  } = useCms();

  const isPrivilegedAdmin = adminRole === 'owner' || adminRole === 'admin';
  const visibleNavItems = useMemo(
    () =>
      NAV_ITEMS.filter((item) => {
        if (isPrivilegedAdmin) return true;
        return item.id !== 'bookings' && item.id !== 'inquiries' && item.id !== 'settings';
      }),
    [isPrivilegedAdmin]
  );

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    ensureAdminAuth();
  }, [ensureAdminAuth]);

  useEffect(() => {
    if (!visibleNavItems.some((item) => item.id === activeTab)) {
      setActiveTab('overview');
    }
  }, [visibleNavItems, activeTab]);

  const notify = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  if (!authReady || adminCheckPending) {
    return (
      <div className="min-h-screen bg-[var(--studio-canvas)] flex items-center justify-center p-6">
        <div className="text-sm font-mono text-[var(--studio-ink-muted)]">Verifying administrator session...</div>
      </div>
    );
  }

  // Unauthenticated Login Gate
  if (!user) {
    return (
      <div className="relative min-h-screen bg-[var(--studio-canvas)] text-[var(--studio-ink)] flex items-center justify-center p-6">
        <SeoHeadSync title={`Admin Login | ${settings.companyName}`} description="Restricted studio administration." noindex />
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2">
          <GoogleTranslator />
          <ThemeToggle showLabel />
        </div>
        <div className="max-w-md w-full bg-[var(--studio-surface)] border border-[var(--studio-border-strong)] p-8 sm:p-10 space-y-6">
          <div className="space-y-2">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-[var(--studio-bronze)]">
              Restricted Access
            </p>
            <h1 className="font-editorial text-3xl font-semibold text-[var(--studio-ink)]">
              {settings.companyName} Admin
            </h1>
            <p className="text-sm text-[var(--studio-ink-muted)] leading-relaxed">
              Sign in with an authorized Google administrator account to manage bookings, media
              assets, promotional offers, and site content.
            </p>
          </div>

          {authError && (
            <div className="p-3 bg-[var(--studio-error-bg)] border border-[var(--studio-error-border)] text-xs text-[var(--studio-error-text)]">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={async () => {
              setAuthError('');
              try {
                await signInWithGoogle();
              } catch (err) {
                setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
              }
            }}
            className="w-full py-3 px-5 bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Sign In with Google
          </button>

          <div className="pt-2 border-t border-[var(--studio-border)] text-center">
            <Link to="/" className="text-xs text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]">
              ← Return to Public Website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated but Unauthorized Role Gate
  if (!isAdmin) {
    return (
      <div className="relative min-h-screen bg-[var(--studio-canvas)] text-[var(--studio-ink)] flex items-center justify-center p-6">
        <SeoHeadSync title={`Access Denied | ${settings.companyName}`} description="Unauthorized." noindex />
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2">
          <GoogleTranslator />
          <ThemeToggle showLabel />
        </div>
        <div className="max-w-md w-full bg-[var(--studio-surface)] border border-[var(--studio-border-strong)] p-8 space-y-5">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#DC2626] dark:text-[#F87171]">
            Authorization Required
          </p>
          <h1 className="font-editorial text-2xl font-semibold text-[var(--studio-ink)]">
            Account Not Authorized
          </h1>
          <p className="text-sm text-[var(--studio-ink-muted)] leading-relaxed">
            You are currently signed in as <strong className="text-[var(--studio-ink)]">{user.email}</strong>,
            which is not listed in the Amani Studio authorized administrators registry.
          </p>
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void logoutAdmin()}
              className="px-5 py-2.5 bg-[var(--studio-primary-bg)] hover:bg-[var(--studio-primary-hover)] text-[var(--studio-primary-text)] text-xs font-semibold cursor-pointer transition-colors"
            >
              Sign Out &amp; Switch Account
            </button>
            <Link to="/" className="text-xs text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]">
              Return Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const pendingCount = bookings.filter((b) => b.status === 'Pending').length;
  const confirmedCount = bookings.filter((b) => b.status === 'Confirmed').length;
  const activeTabLabel = visibleNavItems.find((n) => n.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-[var(--studio-canvas)] text-[var(--studio-ink)] flex">
      <SeoHeadSync title={`${activeTabLabel} — Admin | ${settings.companyName}`} description="Admin CMS" noindex />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#141413] text-[#D6D3D1] border-r border-white/10">
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <span className="font-editorial text-lg font-semibold text-white truncate">
            {settings.companyName}
          </span>
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#F59E0B]">
            {adminRole || 'CMS'}
          </span>
        </div>

        <nav aria-label="Admin Navigation" className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#B45309] text-white'
                    : 'text-[#A8A29E] hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-xs">
            <p className="text-white font-medium truncate">
              {user.displayName || 'Administrator'}{' '}
              <span className="text-[10px] font-mono uppercase text-[#F59E0B]">
                ({adminRole || 'staff'})
              </span>
            </p>
            <p className="text-[#A8A29E] truncate text-[11px]">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void logoutAdmin()}
            className="w-full flex items-center justify-center gap-2 py-2 border border-white/15 text-xs text-[#E7E5E4] hover:bg-white/10 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-[#141413] text-[#D6D3D1] flex flex-col h-full">
            <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
              <span className="font-editorial text-lg font-semibold text-white">
                {settings.companyName}
              </span>
              <button type="button" onClick={() => setSidebarOpen(false)} className="text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium cursor-pointer ${
                      active ? 'bg-[#B45309] text-white' : 'text-[#A8A29E] hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => void logoutAdmin()}
                className="w-full py-2 border border-white/15 text-xs text-white cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 bg-[var(--studio-surface)] border-b border-[var(--studio-border)] px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden p-2 border border-[var(--studio-border)] text-[var(--studio-ink)] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <p className="text-xs font-mono text-[var(--studio-ink-subtle)] truncate">
              Admin <span className="mx-1">/</span>{' '}
              <span className="text-[var(--studio-ink)] font-semibold">{activeTabLabel}</span>
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-border-strong)] hover:bg-[var(--studio-surface-muted)] text-xs font-medium text-[var(--studio-ink)] whitespace-nowrap shrink-0 transition-colors"
            >
              <span>View Public Site</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <GoogleTranslator className="hidden sm:inline-flex" />
            <ThemeToggle showLabel />
          </div>
        </header>

        {toast && (
          <div
            role="status"
            className={`mx-4 sm:mx-8 mt-4 p-3.5 border text-xs font-medium flex items-center justify-between gap-3 ${
              toast.type === 'success'
                ? 'bg-[var(--studio-success-bg)] border-[var(--studio-success-border)] text-[var(--studio-success-text)]'
                : 'bg-[var(--studio-error-bg)] border-[var(--studio-error-border)] text-[var(--studio-error-text)]'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
            <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {cmsError && (
          <div
            role="alert"
            className="mx-4 sm:mx-8 mt-4 p-3.5 border border-[var(--studio-warning-border)] bg-[var(--studio-warning-bg)] text-[var(--studio-warning-text)] text-xs font-medium flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{cmsError}</span>
          </div>
        )}

        <main className="p-4 sm:p-8 flex-1">
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                {[
                  ...(isPrivilegedAdmin
                    ? [
                        { label: 'Total Bookings', value: bookings.length, tab: 'bookings' as AdminTab },
                        { label: 'Pending Review', value: pendingCount, tab: 'bookings' as AdminTab },
                        { label: 'Equipment Orders', value: productOrders.length, tab: 'shop' as AdminTab },
                        { label: 'Confirmed Bookings', value: confirmedCount, tab: 'bookings' as AdminTab },
                      ]
                    : [{ label: 'Equipment Shop', value: offers.length > 0 ? 'Active' : 'Catalog', tab: 'shop' as AdminTab }]),
                  { label: 'Active Offers', value: offers.filter((o) => o.published).length, tab: 'offers' as AdminTab },
                  { label: 'Media Assets', value: mediaAssets.length, tab: 'media' as AdminTab },
                ].map((kpi) => (
                  <button
                    key={kpi.label}
                    type="button"
                    onClick={() => setActiveTab(kpi.tab)}
                    className="bg-[var(--studio-surface)] border border-[var(--studio-border)] hover:border-[var(--studio-bronze)] p-5 text-left transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-[var(--studio-ink-subtle)]">{kpi.label}</p>
                    <p className="font-mono text-2xl font-semibold text-[var(--studio-ink)] mt-2 tabular-nums">
                      {kpi.value}
                    </p>
                  </button>
                ))}
              </div>

              {isPrivilegedAdmin && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-[var(--studio-border)] pb-3">
                      <h2 className="text-base font-semibold text-[var(--studio-ink)]">Recent Booking Requests</h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('bookings')}
                        className="text-xs font-medium text-[var(--studio-bronze)] cursor-pointer"
                      >
                        Manage All
                      </button>
                    </div>
                    {bookings.length === 0 ? (
                      <p className="text-sm text-[var(--studio-ink-subtle)] py-4">No booking requests submitted yet.</p>
                    ) : (
                      <div className="divide-y divide-[var(--studio-border)]">
                        {bookings.slice(0, 5).map((b) => (
                          <div key={b.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                            <div className="min-w-0">
                              <p className="font-medium text-[var(--studio-ink)] truncate">{b.fullName}</p>
                              <p className="text-xs text-[var(--studio-ink-subtle)] truncate">
                                {b.service} · {b.eventDate}
                              </p>
                            </div>
                            <span className="font-mono text-xs text-[var(--studio-bronze)] shrink-0">{b.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-[var(--studio-border)] pb-3">
                      <h2 className="text-base font-semibold text-[var(--studio-ink)]">Recent Customer Inquiries</h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('inquiries')}
                        className="text-xs font-medium text-[var(--studio-bronze)] cursor-pointer"
                      >
                        View Inbox
                      </button>
                    </div>
                    {contactMessages.length === 0 ? (
                      <p className="text-sm text-[var(--studio-ink-subtle)] py-4">No contact inquiries yet.</p>
                    ) : (
                      <div className="divide-y divide-[var(--studio-border)]">
                        {contactMessages.slice(0, 5).map((m) => (
                          <div key={m.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                            <div className="min-w-0">
                              <p className="font-medium text-[var(--studio-ink)] truncate">{m.subject}</p>
                              <p className="text-xs text-[var(--studio-ink-subtle)] truncate">
                                {m.fullName} · {formatTimestamp(m.createdAt)}
                              </p>
                            </div>
                            <span className="font-mono text-xs text-[var(--studio-ink-muted)] shrink-0">{m.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'bookings' && isPrivilegedAdmin && <AdminBookingsPanel onNotify={notify} />}
          {activeTab === 'shop' && <AdminShopPanel onNotify={notify} />}
          {activeTab === 'media' && <AdminMediaLibrary onNotify={notify} />}
          {activeTab === 'header' && <AdminHeaderNavEditor onNotify={notify} />}
          {activeTab === 'hero' && <AdminHeroCarouselEditor onNotify={notify} />}
          {activeTab === 'about' && <AdminAboutSocialEditor onNotify={notify} />}
          {activeTab === 'services' && <AdminServicesEditor onNotify={notify} />}
          {activeTab === 'podcasts' && <AdminPodcastsEditor onNotify={notify} />}
          {activeTab === 'offers' && <AdminOffersEditor onNotify={notify} />}
          {activeTab === 'gallery' && <AdminGalleryEditor onNotify={notify} />}
          {activeTab === 'team' && <AdminTeamTestimonialsEditor onNotify={notify} />}
          {activeTab === 'inquiries' && isPrivilegedAdmin && <AdminInquiriesFooterPanel onNotify={notify} />}
          {activeTab === 'settings' && isPrivilegedAdmin && <AdminSettingsAndUsers onNotify={notify} />}
        </main>
      </div>
    </div>
  );
}
