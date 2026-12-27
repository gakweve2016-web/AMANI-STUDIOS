import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { verifyMediaUrl } from '../hooks/useVerifiedMediaUrl';
import {
  readCachedSettingsSnapshot,
  readWindowBootstrap,
  writeCachedSettingsSnapshot,
} from '../lib/bootstrap';
import {
  getFirebaseAuth,
  getFirebaseDb,
  getFirebaseStorage,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { normalizeMediaFraming } from '../lib/mediaFraming';
import type { ProcessedMediaResult } from '../lib/mediaProcessor';
import {
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
  normalizeYouTubeWatchUrl,
} from '../lib/youtube';
import {
  BOOTSTRAP_OWNER_EMAILS,
  DEFAULT_GALLERY,
  DEFAULT_HERO_SLIDES,
  DEFAULT_MEDIA_ASSETS,
  DEFAULT_OFFERS,
  DEFAULT_PRODUCTS,
  DEFAULT_SERVICES,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_TEAM,
  DEFAULT_TESTIMONIALS,
  isBootstrapOwnerEmail,
  OWNER_EMAIL,
} from '../lib/seedData';
import type {
  AdminRole,
  AdminUserRecord,
  BookingRequest,
  BookingStatus,
  ContactMessage,
  GalleryItem,
  HeroSlide,
  HostingerStorageStatus,
  MediaAsset,
  MediaFraming,
  MessageStatus,
  NewsletterSubscriber,
  ProductItem,
  ProductOrder,
  ProductOrderStatus,
  PromotionalOffer,
  ServiceItem,
  ServiceVideoItem,
  SiteSettings,
  TeamMember,
  TestimonialItem,
} from '../types/cms';

export type StorageBackendStatus =
  | 'checking'
  | 'hostinger-storage'
  | 'storage-unavailable';

interface CmsContextValue {
  loading: boolean;
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  adminRole: AdminRole | null;
  adminCheckPending: boolean;
  storageStatus: StorageBackendStatus;
  hostingerStorageStatus: HostingerStorageStatus | null;
  cmsError: string | null;
  isSeeded: boolean;
  settings: SiteSettings;
  heroSlides: HeroSlide[];
  services: ServiceItem[];
  offers: PromotionalOffer[];
  products: ProductItem[];
  team: TeamMember[];
  gallery: GalleryItem[];
  testimonials: TestimonialItem[];
  mediaAssets: MediaAsset[];
  mediaUsageMap: Record<string, string[]>;
  bookings: BookingRequest[];
  productOrders: ProductOrder[];
  contactMessages: ContactMessage[];
  subscribers: NewsletterSubscriber[];
  adminUsers: AdminUserRecord[];
  preselectedService: string;
  setPreselectedService: (service: string) => void;
  signInWithGoogle: () => Promise<void>;
  logoutAdmin: () => Promise<void>;
  ensureSeeded: () => Promise<void>;
  checkCloudStorageStatus: () => Promise<'hostinger-storage' | 'storage-unavailable'>;
  verifyHostingerStorage: () => Promise<HostingerStorageStatus & { ok: boolean }>;
  saveSiteSettings: (next: SiteSettings) => Promise<void>;
  saveHeroSlide: (slide: HeroSlide) => Promise<void>;
  deleteHeroSlide: (id: string) => Promise<void>;
  saveService: (service: ServiceItem) => Promise<void>;
  deleteService: (id: string) => Promise<void>;
  saveOffer: (offer: PromotionalOffer) => Promise<void>;
  deleteOffer: (id: string) => Promise<void>;
  saveProduct: (product: ProductItem) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  saveTeamMember: (member: TeamMember) => Promise<void>;
  deleteTeamMember: (id: string) => Promise<void>;
  swapTeamOrder: (a: TeamMember, b: TeamMember) => Promise<void>;
  saveGalleryItem: (item: GalleryItem) => Promise<void>;
  deleteGalleryItem: (id: string) => Promise<void>;
  swapGalleryOrder: (a: GalleryItem, b: GalleryItem) => Promise<void>;
  saveTestimonial: (item: TestimonialItem) => Promise<void>;
  deleteTestimonial: (id: string) => Promise<void>;
  uploadMediaFiles: (
    files: File[],
    category: string,
    framing?: MediaFraming,
    onProgress?: (percent: number) => void
  ) => Promise<MediaAsset[]>;
  addYouTubeVideoAsset: (params: {
    url: string;
    title?: string;
    category?: string;
    altText?: string;
    framing?: MediaFraming;
  }) => Promise<MediaAsset>;
  replaceMediaFile: (
    asset: MediaAsset,
    newFile: File,
    onProgress?: (percent: number) => void
  ) => Promise<MediaAsset>;
  updateMediaMetadata: (
    id: string,
    updates: { filename?: string; category: string; altText: string; framing?: MediaFraming }
  ) => Promise<void>;
  deleteMediaAsset: (
    asset: MediaAsset,
    options?: { detachReferences?: boolean }
  ) => Promise<{ detachedCount: number; hiddenCount: number }>;
  deleteMediaAssetIfUnused: (
    target: { mediaId?: string; url?: string; storagePath?: string },
    nextSettingsSnapshot?: SiteSettings,
    exclude?: {
      collection:
        | 'hero_slides'
        | 'services'
        | 'offers'
        | 'products'
        | 'team_members'
        | 'gallery_items'
        | 'testimonials';
      id: string;
    }
  ) => Promise<void>;
  updateBookingStatus: (id: string, status: BookingStatus, adminNotes?: string) => Promise<void>;
  deleteBooking: (id: string) => Promise<void>;
  updateProductOrderStatus: (
    id: string,
    status: ProductOrderStatus,
    adminNotes?: string
  ) => Promise<void>;
  deleteProductOrder: (id: string) => Promise<void>;
  updateContactStatus: (id: string, status: MessageStatus) => Promise<void>;
  deleteContactMessage: (id: string) => Promise<void>;
  deleteSubscriber: (id: string) => Promise<void>;
  addAdminUser: (email: string, name: string, role: AdminRole) => Promise<void>;
  removeAdminUser: (emailId: string) => Promise<void>;
  ensureAdminAuth: () => void;
  getAuthToken: () => Promise<string | null>;
}

const CmsContext = createContext<CmsContextValue | null>(null);

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback.slice(0, maxLen);
  return value.slice(0, maxLen);
}

function sanitizeSiteSettingsPayload(next: SiteSettings): Record<string, unknown> {
  const companyName = clampString(next.companyName, 100).trim() || DEFAULT_SITE_SETTINGS.companyName;
  const currencyCode = clampString(next.currencyCode, 10).trim();
  const currencySymbol = clampString(next.currencySymbol, 10).trim();

  const rawInterval = Number(next.heroIntervalMs);
  const heroIntervalMs =
    Number.isFinite(rawInterval) && rawInterval > 0
      ? Math.min(20000, Math.max(2000, Math.round(rawInterval)))
      : DEFAULT_SITE_SETTINGS.heroIntervalMs;

  const navLinks = Array.isArray(next.navLinks)
    ? next.navLinks.slice(0, 12).map((link, idx) => ({
        id: clampString(link?.id, 64, `nav_${idx}`),
        label: clampString(link?.label, 60, 'Link'),
        href: clampString(link?.href, 240, '/'),
        visible: Boolean(link?.visible),
      }))
    : DEFAULT_SITE_SETTINGS.navLinks;

  const socialLinks = Array.isArray(next.socialLinks)
    ? next.socialLinks.slice(0, 10).map((soc, idx) => ({
        id: clampString(soc?.id, 64, `soc_${idx}`),
        platform: clampString(soc?.platform, 40, 'Social'),
        url: clampString(soc?.url, 500, ''),
        handle: clampString(soc?.handle, 80, ''),
        enabled: Boolean(soc?.enabled),
      }))
    : DEFAULT_SITE_SETTINGS.socialLinks;

  const payload: Record<string, unknown> = {
    companyName,
    tagline: clampString(next.tagline, 200),
    logoMediaId: clampString(next.logoMediaId, 128),
    logoUrl: clampString(next.logoUrl, 1500),
    logoStoragePath: clampString(next.logoStoragePath, 500),
    faviconMediaId: clampString(next.faviconMediaId, 128),
    faviconUrl: clampString(next.faviconUrl, 1500),
    faviconStoragePath: clampString(next.faviconStoragePath, 500),
    announcementEnabled: Boolean(next.announcementEnabled),
    announcementText: clampString(next.announcementText, 240),
    announcementLinkText: clampString(next.announcementLinkText, 60),
    announcementLinkHref: clampString(next.announcementLinkHref, 240),
    navLinks,
    heroIntervalMs,
    aboutHeading: clampString(next.aboutHeading, 140),
    aboutDescription: clampString(next.aboutDescription, 2000),
    aboutServicesSummary: clampString(next.aboutServicesSummary, 2000),
    aboutImageMediaId: clampString(next.aboutImageMediaId, 128),
    aboutImageUrl: clampString(next.aboutImageUrl, 1500),
    aboutImageStoragePath: clampString(next.aboutImageStoragePath, 500),
    aboutImageAlt: clampString(next.aboutImageAlt, 200),
    socialLinks,
    contactEmail: clampString(next.contactEmail, 160),
    contactPhone: clampString(next.contactPhone, 60),
    whatsappNumber: clampString(next.whatsappNumber, 40),
    physicalAddress: clampString(next.physicalAddress, 300),
    serviceArea: clampString(next.serviceArea, 200),
    footerDescription: clampString(next.footerDescription, 600),
    copyrightText: clampString(next.copyrightText, 200),
    privacyPolicyContent: clampString(next.privacyPolicyContent, 15000),
    termsContent: clampString(next.termsContent, 15000),
    currencyCode: currencyCode.length >= 2 ? currencyCode : DEFAULT_SITE_SETTINGS.currencyCode,
    currencySymbol: currencySymbol.length >= 1 ? currencySymbol : DEFAULT_SITE_SETTINGS.currencySymbol,
    seoTitle: clampString(next.seoTitle, 120),
    seoDescription: clampString(next.seoDescription, 320),
    seoKeywords: clampString(next.seoKeywords, 500),
    ogImageMediaId: clampString(next.ogImageMediaId, 128),
    ogImageUrl: clampString(next.ogImageUrl, 1500),
    ogImageStoragePath: clampString(next.ogImageStoragePath, 500),
    googleAnalyticsId: clampString(next.googleAnalyticsId, 60),
    googleSearchConsoleCode: clampString(next.googleSearchConsoleCode, 120),
    adminNotifyEmail: clampString(next.adminNotifyEmail, 160),
    notifyOnNewBooking: Boolean(next.notifyOnNewBooking),
    sendCustomerAckEmail: Boolean(next.sendCustomerAckEmail),
  };

  if (next.logoFraming && next.logoUrl) {
    payload.logoFraming = normalizeMediaFraming(next.logoFraming);
  }
  if (next.aboutImageFraming && next.aboutImageUrl) {
    payload.aboutImageFraming = normalizeMediaFraming(next.aboutImageFraming);
  }

  return payload;
}

export function CmsProvider({ children }: { children: React.ReactNode }) {
  const initialBootstrap = useRef(readWindowBootstrap()).current;
  const initialCachedSettings = useRef(
    initialBootstrap ? null : readCachedSettingsSnapshot()
  ).current;

  const [loading, setLoading] = useState(!initialBootstrap);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [adminCheckPending, setAdminCheckPending] = useState(true);
  const [storageStatus, setStorageStatus] = useState<StorageBackendStatus>('checking');
  const [hostingerStorageStatus, setHostingerStorageStatus] = useState<HostingerStorageStatus | null>(null);
  const [cmsError, setCmsError] = useState<string | null>(null);
  const [isSeeded, setIsSeeded] = useState(Boolean(initialBootstrap?.isSeeded));
  const isSeededRef = useRef(Boolean(initialBootstrap?.isSeeded));
  const [settingsServerSynced, setSettingsServerSynced] = useState(false);
  const seedingInFlightRef = useRef(false);
  const aiServiceBackfillCheckedRef = useRef(false);
  const deleteMediaAssetIfUnusedRef = useRef<CmsContextValue['deleteMediaAssetIfUnused'] | null>(null);
  const cloudStorageProbeRef = useRef<Promise<
    'hostinger-storage' | 'storage-unavailable'
  > | null>(null);

  const [settings, setSettings] = useState<SiteSettings>(() =>
    initialBootstrap?.settings
      ? { ...DEFAULT_SITE_SETTINGS, ...initialBootstrap.settings }
      : initialCachedSettings
        ? { ...DEFAULT_SITE_SETTINGS, ...initialCachedSettings }
        : DEFAULT_SITE_SETTINGS
  );
  const [heroSlides, setHeroSlides] = useState<HeroSlide[]>(() =>
    initialBootstrap?.heroSlides?.length ? initialBootstrap.heroSlides : DEFAULT_HERO_SLIDES
  );
  const [services, setServices] = useState<ServiceItem[]>(() =>
    initialBootstrap?.services?.length ? initialBootstrap.services : DEFAULT_SERVICES
  );
  const [offers, setOffers] = useState<PromotionalOffer[]>(() =>
    initialBootstrap?.offers?.length ? initialBootstrap.offers : DEFAULT_OFFERS
  );
  const [products, setProducts] = useState<ProductItem[]>(() =>
    initialBootstrap?.products?.length ? initialBootstrap.products : DEFAULT_PRODUCTS
  );
  const [team, setTeam] = useState<TeamMember[]>(() =>
    initialBootstrap?.team?.length ? initialBootstrap.team : DEFAULT_TEAM
  );
  const [gallery, setGallery] = useState<GalleryItem[]>(() =>
    initialBootstrap?.gallery?.length ? initialBootstrap.gallery : DEFAULT_GALLERY
  );
  const [testimonials, setTestimonials] = useState<TestimonialItem[]>(() =>
    initialBootstrap?.testimonials?.length
      ? initialBootstrap.testimonials
      : DEFAULT_TESTIMONIALS
  );
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>(DEFAULT_MEDIA_ASSETS);

  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [productOrders, setProductOrders] = useState<ProductOrder[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRecord[]>([]);
  const [preselectedService, setPreselectedService] = useState('');

  const [authActivationSeq, setAuthActivationSeq] = useState(() =>
    typeof window !== 'undefined' && window.location.pathname.startsWith('/admin') ? 1 : 0
  );
  const ensureAdminAuth = useCallback(() => {
    setAuthActivationSeq((prev) => (prev === 0 ? 1 : prev));
  }, []);

  const getAuthToken = useCallback(async () => {
    const { auth } = await getFirebaseAuth();
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const checkCloudStorageStatus = useCallback(async (): Promise<
    'hostinger-storage' | 'storage-unavailable'
  > => {
    if (cloudStorageProbeRef.current) {
      return cloudStorageProbeRef.current;
    }

    const probe = (async (): Promise<'hostinger-storage' | 'storage-unavailable'> => {
      try {
        const token = await getAuthToken();
        if (token) {
          const res = await fetch('/api/admin/media/status', {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          });
          if (res.ok) {
            const statusJson = (await res.json()) as HostingerStorageStatus;
            setHostingerStorageStatus(statusJson);
            if (statusJson.configured && statusJson.writable) {
              setStorageStatus('hostinger-storage');
              return 'hostinger-storage';
            }
          }
        }
      } catch {
        // Handled below
      }
      setStorageStatus('storage-unavailable');
      return 'storage-unavailable';
    })().finally(() => {
      cloudStorageProbeRef.current = null;
    });

    cloudStorageProbeRef.current = probe;
    return probe;
  }, [getAuthToken]);

  const verifyHostingerStorage = useCallback(async (): Promise<
    HostingerStorageStatus & { ok: boolean }
  > => {
    const token = await getAuthToken();
    if (!token) {
      throw new Error('Administrator authentication required.');
    }
    const res = await fetch('/api/admin/media/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const data = (await res.json()) as HostingerStorageStatus & { ok: boolean };
    setHostingerStorageStatus(data);
    setStorageStatus(data.ok && data.writable ? 'hostinger-storage' : 'storage-unavailable');
    return data;
  }, [getAuthToken]);

  const revalidateServerSeoCache = useCallback(async () => {
    try {
      const token = await getAuthToken();
      if (!token) return;
      await fetch('/api/admin/revalidate-cache', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Non-blocking cache invalidation
    }
  }, [getAuthToken]);

  // Monitor auth state & verify admin role only when Admin workspace is accessed or triggered
  useEffect(() => {
    if (authActivationSeq === 0) {
      return;
    }

    let cancelled = false;
    let unsub: (() => void) | null = null;

    void (async () => {
      try {
        const [{ onAuthStateChanged }, { auth }] = await Promise.all([
          import('firebase/auth'),
          getFirebaseAuth(),
        ]);
        if (cancelled) return;

        unsub = onAuthStateChanged(auth, async (currentUser) => {
          if (cancelled) return;
          setUser(currentUser);
          setAuthReady(true);

          if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
            setIsAdmin(false);
            setAdminRole(null);
            setAdminCheckPending(false);
            return;
          }

          setAdminCheckPending(true);
          try {
            const normalizedEmail = currentUser.email.toLowerCase();
            let authorized = isBootstrapOwnerEmail(normalizedEmail);
            let detectedRole: AdminRole | null = authorized ? 'owner' : null;

            if (!authorized) {
              const [{ doc, getDoc }, db] = await Promise.all([
                import('firebase/firestore'),
                getFirebaseDb(),
              ]);
              const adminDoc = await getDoc(doc(db, 'admin_emails', normalizedEmail));
              if (adminDoc.exists()) {
                const roleVal = (adminDoc.data() as { role?: AdminRole }).role;
                if (roleVal === 'admin' || roleVal === 'editor') {
                  authorized = true;
                  detectedRole = roleVal;
                }
              }
            }

            if (authorized) {
              const token = await currentUser.getIdToken();
              const res = await fetch('/api/admin/verify', {
                headers: { Authorization: `Bearer ${token}` },
              });
              if (res.ok) {
                const verifyData = (await res.json().catch(() => null)) as {
                  authorized?: boolean;
                  role?: AdminRole;
                } | null;
                authorized = Boolean(verifyData?.authorized);
                detectedRole = verifyData?.role || detectedRole;
              } else {
                authorized = false;
                detectedRole = null;
              }
            }

            if (!cancelled) {
              setIsAdmin(authorized);
              setAdminRole(authorized ? detectedRole : null);
            }
          } catch {
            if (!cancelled) {
              setIsAdmin(false);
              setAdminRole(null);
            }
          } finally {
            if (!cancelled) {
              setAdminCheckPending(false);
            }
          }
        });
      } catch {
        if (!cancelled) {
          setAuthReady(true);
          setAdminCheckPending(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [authActivationSeq]);

  // Public Firestore listeners (deferred on SSR-bootstrapped public routes to eliminate main-thread & JS bundle work at first paint)
  useEffect(() => {
    let settled = false;
    let disposed = false;
    let idleHandle: number | null = null;
    let delayHandle: number | null = null;
    const unsubs: Array<() => void> = [];

    const markSettled = () => {
      if (!settled) {
        settled = true;
        setLoading(false);
      }
    };
    const recordListenerError = (path: string, error: unknown) => {
      const msg = error instanceof Error ? error.message : String(error);
      console.error(`Firestore listener error on ${path}:`, msg);
      setCmsError(`Live sync interrupted on ${path}. Showing latest cached or studio defaults.`);
    };

    const startRealtimeSync = async () => {
      if (disposed) return;
      try {
        const [{ collection, doc, onSnapshot, orderBy, query }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        if (disposed) return;

        unsubs.push(
          onSnapshot(
            doc(db, 'site_settings', 'main'),
            (snap) => {
              if (!snap.metadata.fromCache) {
                setSettingsServerSynced(true);
              }
              if (snap.exists()) {
                isSeededRef.current = true;
                setIsSeeded(true);
                const merged = {
                  ...DEFAULT_SITE_SETTINGS,
                  ...(snap.data() as Partial<SiteSettings>),
                };
                setSettings(merged);
                writeCachedSettingsSnapshot(merged);
              } else {
                isSeededRef.current = false;
                setIsSeeded(false);
                setSettings(DEFAULT_SITE_SETTINGS);
              }
              markSettled();
            },
            (error) => {
              markSettled();
              recordListenerError('site_settings/main', error);
            }
          ),
          onSnapshot(
            query(collection(db, 'hero_slides'), orderBy('order', 'asc')),
            (snap) => {
              if (!snap.empty) {
                const defaultSlide6 = DEFAULT_HERO_SLIDES.find((s) => s.id === 'slide_6');
                const loaded = snap.docs.map((d) => {
                  const slide = {
                    id: d.id,
                    ...(d.data() as Omit<HeroSlide, 'id'>),
                  };
                  if (
                    d.id === 'slide_6' &&
                    defaultSlide6 &&
                    slide.imageUrl === '/src/assets/images/offer_sound_events_1795005477102.jpg'
                  ) {
                    return {
                      ...slide,
                      mediaId: defaultSlide6.mediaId,
                      imageUrl: defaultSlide6.imageUrl,
                      altText: defaultSlide6.altText,
                    };
                  }
                  return slide;
                });
                setHeroSlides([...loaded].sort((a, b) => (a.order ?? 99) - (b.order ?? 99)));
              } else {
                setHeroSlides(isSeededRef.current ? [] : DEFAULT_HERO_SLIDES);
              }
            },
            (error) => recordListenerError('hero_slides', error)
          ),
          onSnapshot(
            query(collection(db, 'services'), orderBy('order', 'asc')),
            (snap) => {
              if (!snap.empty) {
                const loaded = snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<ServiceItem, 'id'>),
                }));
                const deletedAi =
                  typeof window !== 'undefined' &&
                  window.localStorage.getItem('amani_deleted_svc_ai_content') === '1';
                const defaultAiService = DEFAULT_SERVICES.find((s) => s.id === 'svc_ai_content');
                const hasAiService = loaded.some(
                  (s) => s.id === 'svc_ai_content' || s.slug === 'ai-content-creation'
                );
                if (!deletedAi && !hasAiService && defaultAiService && !isSeededRef.current) {
                  setServices(
                    [...loaded, defaultAiService].sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
                  );
                } else {
                  setServices(loaded);
                }
              } else {
                setServices(isSeededRef.current ? [] : DEFAULT_SERVICES);
              }
            },
            (error) => recordListenerError('services', error)
          ),
          onSnapshot(
            query(collection(db, 'offers'), orderBy('order', 'asc')),
            (snap) => {
              if (!snap.empty) {
                setOffers(
                  snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PromotionalOffer, 'id'>) }))
                );
              } else {
                setOffers(isSeededRef.current ? [] : DEFAULT_OFFERS);
              }
            },
            (error) => recordListenerError('offers', error)
          ),
          onSnapshot(
            query(collection(db, 'team_members'), orderBy('order', 'asc')),
            (snap) => {
              if (!snap.empty) {
                setTeam(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeamMember, 'id'>) })));
              } else {
                setTeam(isSeededRef.current ? [] : DEFAULT_TEAM);
              }
            },
            (error) => recordListenerError('team_members', error)
          ),
          onSnapshot(
            query(collection(db, 'gallery_items'), orderBy('order', 'asc')),
            (snap) => {
              if (!snap.empty) {
                setGallery(
                  snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) }))
                );
              } else {
                setGallery(isSeededRef.current ? [] : DEFAULT_GALLERY);
              }
            },
            (error) => recordListenerError('gallery_items', error)
          ),
          onSnapshot(
            query(collection(db, 'testimonials'), orderBy('order', 'asc')),
            (snap) => {
              if (!snap.empty) {
                setTestimonials(
                  snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TestimonialItem, 'id'>) }))
                );
              } else {
                setTestimonials(isSeededRef.current ? [] : DEFAULT_TESTIMONIALS);
              }
            },
            (error) => recordListenerError('testimonials', error)
          ),
          onSnapshot(
            query(collection(db, 'products'), orderBy('order', 'asc')),
            (snap) => {
              if (!snap.empty) {
                setProducts(
                  snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductItem, 'id'>) }))
                );
              } else {
                setProducts(isSeededRef.current ? [] : DEFAULT_PRODUCTS);
              }
            },
            (error) => recordListenerError('products', error)
          )
        );
      } catch {
        markSettled();
      }
    };

    let cleanupInteraction: (() => void) | null = null;
    const isAdminRoute =
      typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');
    if (isAdminRoute || authActivationSeq > 0 || !initialBootstrap) {
      void startRealtimeSync();
    } else {
      let triggered = false;
      const triggerSync = () => {
        if (triggered || disposed) return;
        triggered = true;
        if (cleanupInteraction) {
          cleanupInteraction();
          cleanupInteraction = null;
        }
        if (delayHandle !== null) {
          globalThis.clearTimeout(delayHandle);
          delayHandle = null;
        }
        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
          idleHandle = (
            window as Window & {
              requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
            }
          ).requestIdleCallback(() => void startRealtimeSync(), { timeout: 2000 });
        } else {
          void startRealtimeSync();
        }
      };

      const interactionEvents: Array<keyof WindowEventMap> = [
        'pointerdown',
        'keydown',
        'touchstart',
        'scroll',
      ];
      if (typeof window !== 'undefined') {
        interactionEvents.forEach((evt) =>
          window.addEventListener(evt, triggerSync, { passive: true, once: true })
        );
        cleanupInteraction = () => {
          interactionEvents.forEach((evt) => window.removeEventListener(evt, triggerSync));
        };
      }
      delayHandle = globalThis.setTimeout(triggerSync, 6000) as unknown as number;
    }

    return () => {
      disposed = true;
      if (cleanupInteraction) cleanupInteraction();
      if (
        idleHandle !== null &&
        typeof window !== 'undefined' &&
        'cancelIdleCallback' in window
      ) {
        (
          window as Window & { cancelIdleCallback: (id: number) => void }
        ).cancelIdleCallback(idleHandle);
      }
      if (delayHandle !== null) {
        globalThis.clearTimeout(delayHandle);
      }
      unsubs.forEach((fn) => fn());
    };
  }, [initialBootstrap, authActivationSeq]);

  // Admin/Staff Editor listener for centralized media registry & Hostinger storage check
  useEffect(() => {
    if (!authReady || !isAdmin || !user) {
      setMediaAssets(DEFAULT_MEDIA_ASSETS);
      setHostingerStorageStatus(null);
      return;
    }

    void checkCloudStorageStatus();

    let disposed = false;
    let unsubMedia: (() => void) | null = null;
    void (async () => {
      const [{ collection, onSnapshot }, db] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseDb(),
      ]);
      if (disposed) return;
      unsubMedia = onSnapshot(
        collection(db, 'media_assets'),
        (snap) => {
          if (!snap.empty) {
            setMediaAssets(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MediaAsset, 'id'>) }))
            );
          } else {
            setMediaAssets(isSeededRef.current ? [] : DEFAULT_MEDIA_ASSETS);
          }
        },
        (error) => {
          const msg = error instanceof Error ? error.message : String(error);
          console.error('Admin listener error on media_assets:', msg);
          setCmsError('Live sync interrupted on media_assets.');
        }
      );
    })();

    return () => {
      disposed = true;
      if (unsubMedia) unsubMedia();
    };
  }, [authReady, isAdmin, user, checkCloudStorageStatus]);

  // Private Admin/Owner-only listeners (restricted by role to avoid PII reads for editor accounts)
  useEffect(() => {
    const canReadPrivatePii = adminRole === 'owner' || adminRole === 'admin';
    if (!authReady || !isAdmin || !user || !canReadPrivatePii) {
      setBookings([]);
      setProductOrders([]);
      setContactMessages([]);
      setSubscribers([]);
      setAdminUsers([]);
      return;
    }

    const recordPrivateError = (path: string, error: unknown) => {
      const msg = error instanceof Error ? error.message : String(error);
      console.error(`Admin listener error on ${path}:`, msg);
      setCmsError(`Unable to load ${path}.`);
    };

    let disposed = false;
    const unsubs: Array<() => void> = [];
    void (async () => {
      const [{ collection, onSnapshot, orderBy, query }, db] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseDb(),
      ]);
      if (disposed) return;

      unsubs.push(
        onSnapshot(
          query(collection(db, 'bookings'), orderBy('createdAt', 'desc')),
          (snap) => {
            setBookings(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BookingRequest, 'id'>) })));
          },
          (error) => recordPrivateError('bookings', error)
        ),
        onSnapshot(
          query(collection(db, 'contact_messages'), orderBy('createdAt', 'desc')),
          (snap) => {
            setContactMessages(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContactMessage, 'id'>) }))
            );
          },
          (error) => recordPrivateError('contact_messages', error)
        ),
        onSnapshot(
          query(collection(db, 'newsletter_subscribers'), orderBy('createdAt', 'desc')),
          (snap) => {
            setSubscribers(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NewsletterSubscriber, 'id'>) }))
            );
          },
          (error) => recordPrivateError('newsletter_subscribers', error)
        ),
        onSnapshot(
          collection(db, 'admin_emails'),
          (snap) => {
            setAdminUsers(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminUserRecord, 'id'>) }))
            );
          },
          (error) => recordPrivateError('admin_emails', error)
        ),
        onSnapshot(
          query(collection(db, 'product_orders'), orderBy('createdAt', 'desc')),
          (snap) => {
            setProductOrders(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductOrder, 'id'>) }))
            );
          },
          (error) => recordPrivateError('product_orders', error)
        )
      );
    })();

    return () => {
      disposed = true;
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, isAdmin, user, adminRole]);

  const ensureSeeded = useCallback(async () => {
    if (!isAdmin || seedingInFlightRef.current) return;
    seedingInFlightRef.current = true;
    try {
      const [{ collection, doc, getDoc, serverTimestamp, setDoc, writeBatch }, db] =
        await Promise.all([import('firebase/firestore'), getFirebaseDb()]);
      const settingsRef = doc(db, 'site_settings', 'main');
      let existingExists = false;
      try {
        const existing = await getDoc(settingsRef);
        existingExists = existing.exists();
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, 'site_settings/main');
      }

      if (existingExists) {
        const deletedAi =
          typeof window !== 'undefined' &&
          window.localStorage.getItem('amani_deleted_svc_ai_content') === '1';
        const deletedAiMedia =
          typeof window !== 'undefined' &&
          window.localStorage.getItem('amani_deleted_media_svc_ai_content') === '1';
        if (!deletedAi) {
          try {
            const aiSvcRef = doc(db, 'services', 'svc_ai_content');
            const aiSvcSnap = await getDoc(aiSvcRef);
            if (!aiSvcSnap.exists()) {
              const defaultAiService = DEFAULT_SERVICES.find((s) => s.id === 'svc_ai_content');
              if (defaultAiService) {
                const { id: _svcId, ...svcRest } = defaultAiService;
                await setDoc(aiSvcRef, { ...svcRest, updatedAt: serverTimestamp() });
                await revalidateServerSeoCache();
              }
            }
            if (!deletedAiMedia) {
              const aiMediaRef = doc(db, 'media_assets', 'media_svc_ai_content');
              const aiMediaSnap = await getDoc(aiMediaRef);
              if (!aiMediaSnap.exists()) {
                const defaultAiMedia = DEFAULT_MEDIA_ASSETS.find(
                  (m) => m.id === 'media_svc_ai_content'
                );
                if (defaultAiMedia) {
                  const { id: _mediaId, ...mediaRest } = defaultAiMedia;
                  await setDoc(aiMediaRef, {
                    ...mediaRest,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                }
              }
            }
          } catch {
            // Non-blocking backfill for already-seeded projects
          }
        }
        isSeededRef.current = true;
        setIsSeeded(true);
        return;
      }

      try {
        for (const ownerEmail of BOOTSTRAP_OWNER_EMAILS) {
          await setDoc(doc(db, 'admin_emails', ownerEmail), {
            email: ownerEmail,
            name: ownerEmail === OWNER_EMAIL ? 'Primary Studio Owner' : 'Studio Handover Owner',
            role: 'owner',
            addedBy: OWNER_EMAIL,
            addedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `admin_emails/${OWNER_EMAIL}`);
      }

      const commitCollection = async <T extends { id: string }>(
        collectionName: string,
        items: T[],
        withCreatedAt = false
      ) => {
        try {
          const batch = writeBatch(db);
          for (const item of items) {
            const { id, ...rest } = item;
            batch.set(doc(db, collectionName, id), {
              ...rest,
              ...(withCreatedAt ? { createdAt: serverTimestamp() } : {}),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, collectionName);
        }
      };

      await commitCollection('media_assets', DEFAULT_MEDIA_ASSETS, true);
      await commitCollection('hero_slides', DEFAULT_HERO_SLIDES);
      await commitCollection('services', DEFAULT_SERVICES);
      await commitCollection('offers', DEFAULT_OFFERS);
      await commitCollection('products', DEFAULT_PRODUCTS);
      await commitCollection('team_members', DEFAULT_TEAM);
      await commitCollection('gallery_items', DEFAULT_GALLERY);
      await commitCollection('testimonials', DEFAULT_TESTIMONIALS);

      try {
        await setDoc(settingsRef, { ...DEFAULT_SITE_SETTINGS, updatedAt: serverTimestamp() });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'site_settings/main');
      }

      isSeededRef.current = true;
      setIsSeeded(true);
      await revalidateServerSeoCache();
    } finally {
      seedingInFlightRef.current = false;
    }
  }, [isAdmin, revalidateServerSeoCache]);

  // Automatically seed initial CMS database on first verified admin sign-in once server confirms settings are missing,
  // or run a one-time non-destructive built-in service backfill when already seeded.
  useEffect(() => {
    if (!loading && !adminCheckPending && isAdmin && settingsServerSynced) {
      if (!isSeeded || !aiServiceBackfillCheckedRef.current) {
        aiServiceBackfillCheckedRef.current = true;
        ensureSeeded().catch(() => {
          // Structured Firestore error is already logged by handleFirestoreError
        });
      }
    }
  }, [loading, adminCheckPending, isAdmin, isSeeded, settingsServerSynced, ensureSeeded]);

  const signInWithGoogle = useCallback(async () => {
    ensureAdminAuth();
    const [{ signInWithPopup }, { auth, googleProvider }] = await Promise.all([
      import('firebase/auth'),
      getFirebaseAuth(),
    ]);
    await signInWithPopup(auth, googleProvider);
  }, [ensureAdminAuth]);

  const logoutAdmin = useCallback(async () => {
    const [{ signOut }, { auth }] = await Promise.all([
      import('firebase/auth'),
      getFirebaseAuth(),
    ]);
    await signOut(auth);
  }, []);

  // Compute live media usage map across every public CMS section
  const mediaUsageMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    const addUsage = (mediaId: string | undefined, url: string | undefined, label: string) => {
      for (const asset of mediaAssets) {
        if ((mediaId && asset.id === mediaId) || (url && asset.url === url)) {
          if (!map[asset.id]) map[asset.id] = [];
          if (!map[asset.id].includes(label)) map[asset.id].push(label);
        }
      }
    };

    addUsage(settings.logoMediaId, settings.logoUrl, 'Site Logo');
    addUsage(settings.faviconMediaId, settings.faviconUrl, 'Favicon');
    addUsage(settings.aboutImageMediaId, settings.aboutImageUrl, 'About Section');
    addUsage(settings.ogImageMediaId, settings.ogImageUrl, 'Default OG Image');

    heroSlides.forEach((s, idx) => addUsage(s.mediaId, s.imageUrl, `Hero Slide ${idx + 1}`));
    services.forEach((s) => addUsage(s.mediaId, s.imageUrl, `Service: ${s.title}`));
    offers.forEach((o) => addUsage(o.mediaId, o.imageUrl, `Offer: ${o.title}`));
    products.forEach((p) => addUsage(p.mediaId, p.imageUrl, `Product: ${p.name}`));
    team.forEach((m) => addUsage(m.mediaId, m.imageUrl, `Team: ${m.name}`));
    gallery.forEach((g) => addUsage(g.mediaId, g.imageUrl, `Gallery: ${g.title}`));
    testimonials.forEach((t) => addUsage(t.mediaId, t.imageUrl, `Testimonial: ${t.clientName}`));

    return map;
  }, [mediaAssets, settings, heroSlides, services, offers, products, team, gallery, testimonials]);

  const saveSiteSettings = useCallback(
    async (next: SiteSettings) => {
      const payload = sanitizeSiteSettingsPayload(next);
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'site_settings', 'main'), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        writeCachedSettingsSnapshot({ ...DEFAULT_SITE_SETTINGS, ...next });
        await revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, 'site_settings/main');
      }
    },
    [revalidateServerSeoCache]
  );

  const saveHeroSlide = useCallback(
    async (slide: HeroSlide) => {
      const { id, ...rawData } = slide;
      const targetId = id || `slide_${Date.now()}`;
      const clampedOrder = Math.min(10, Math.max(1, Math.round(Number(rawData.order) || 1)));
      const data: Record<string, unknown> = {
        ...rawData,
        order: clampedOrder,
        title: clampString(rawData.title, 120).trim(),
        subtitle: clampString(rawData.subtitle, 350).trim(),
        ctaText: clampString(rawData.ctaText, 60).trim(),
        ctaHref: clampString(rawData.ctaHref, 240).trim(),
        mediaId: clampString(rawData.mediaId, 128),
        imageUrl: clampString(rawData.imageUrl, 1500),
        altText: clampString(rawData.altText, 200),
        active: Boolean(rawData.active),
      };
      if (rawData.framing) data.framing = normalizeMediaFraming(rawData.framing);
      else delete data.framing;
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'hero_slides', targetId), { ...data, updatedAt: serverTimestamp() });
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, `hero_slides/${targetId}`);
      }
    },
    [revalidateServerSeoCache]
  );

  const saveService = useCallback(
    async (service: ServiceItem) => {
      const { id, ...rawData } = service;
      const data: Record<string, unknown> = { ...rawData };
      if (data.framing) data.framing = normalizeMediaFraming(rawData.framing);
      else delete data.framing;

      if (Array.isArray(rawData.youtubeVideos)) {
        const sanitizedVideos: ServiceVideoItem[] = [];
        const seenVideoIds = new Set<string>();
        for (let idx = 0; idx < rawData.youtubeVideos.length && sanitizedVideos.length < 24; idx++) {
          const entry = rawData.youtubeVideos[idx];
          const watchUrl = normalizeYouTubeWatchUrl(entry?.url);
          const videoId = extractYouTubeVideoId(watchUrl);
          if (!watchUrl || !videoId || seenVideoIds.has(videoId)) continue;
          seenVideoIds.add(videoId);
          const title =
            clampString(entry?.title?.trim() || `YouTube Episode (${videoId})`, 160).trim() ||
            `YouTube Episode (${videoId})`;
          const episodeLabel = clampString(entry?.episodeLabel?.trim() || '', 40).trim();
          const description = clampString(entry?.description?.trim() || '', 600).trim();
          const itemId = clampString(entry?.id?.trim() || `yt_${videoId}_${idx}`, 64).trim();
          sanitizedVideos.push({
            id: itemId || `yt_${videoId}_${idx}`,
            title,
            url: watchUrl,
            published: entry?.published !== false,
            ...(episodeLabel ? { episodeLabel } : {}),
            ...(description ? { description } : {}),
          });
        }
        data.youtubeVideos = sanitizedVideos;
      } else {
        delete data.youtubeVideos;
      }

      const targetId = id || `svc_${Date.now()}`;
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'services', targetId), { ...data, updatedAt: serverTimestamp() });
        await revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `services/${targetId}`);
      }
    },
    [revalidateServerSeoCache]
  );

  const deleteService = useCallback(
    async (id: string) => {
      const target = services.find((s) => s.id === id);
      try {
        if (id === 'svc_ai_content' && typeof window !== 'undefined') {
          window.localStorage.setItem('amani_deleted_svc_ai_content', '1');
        }
        const [{ deleteDoc, doc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await deleteDoc(doc(db, 'services', id));
        if (target && (target.mediaId || target.imageUrl)) {
          await deleteMediaAssetIfUnusedRef.current?.(
            { mediaId: target.mediaId, url: target.imageUrl },
            undefined,
            { collection: 'services', id }
          );
        }
        await revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `services/${id}`);
      }
    },
    [services, revalidateServerSeoCache]
  );

  const saveOffer = useCallback(
    async (offer: PromotionalOffer) => {
      const { id, ...rawData } = offer;
      const data = { ...rawData };
      if (data.framing) data.framing = normalizeMediaFraming(data.framing);
      else delete data.framing;
      const targetId = id || `offer_${Date.now()}`;
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'offers', targetId), { ...data, updatedAt: serverTimestamp() });
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `offers/${targetId}`);
      }
    },
    [revalidateServerSeoCache]
  );

  const deleteOffer = useCallback(
    async (id: string) => {
      const target = offers.find((o) => o.id === id);
      try {
        const [{ deleteDoc, doc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await deleteDoc(doc(db, 'offers', id));
        if (target && (target.mediaId || target.imageUrl)) {
          await deleteMediaAssetIfUnusedRef.current?.(
            { mediaId: target.mediaId, url: target.imageUrl },
            undefined,
            { collection: 'offers', id }
          );
        }
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `offers/${id}`);
      }
    },
    [offers, revalidateServerSeoCache]
  );

  const saveTeamMember = useCallback(
    async (member: TeamMember) => {
      const { id, ...rawData } = member;
      const data = { ...rawData };
      if (data.framing) data.framing = normalizeMediaFraming(data.framing);
      else delete data.framing;
      const targetId = id || `team_${Date.now()}`;
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'team_members', targetId), { ...data, updatedAt: serverTimestamp() });
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `team_members/${targetId}`);
      }
    },
    [revalidateServerSeoCache]
  );

  const deleteTeamMember = useCallback(
    async (id: string) => {
      const target = team.find((m) => m.id === id);
      try {
        const [{ deleteDoc, doc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await deleteDoc(doc(db, 'team_members', id));
        if (target && (target.mediaId || target.imageUrl)) {
          await deleteMediaAssetIfUnusedRef.current?.(
            { mediaId: target.mediaId, url: target.imageUrl },
            undefined,
            { collection: 'team_members', id }
          );
        }
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `team_members/${id}`);
      }
    },
    [team, revalidateServerSeoCache]
  );

  const swapTeamOrder = useCallback(
    async (a: TeamMember, b: TeamMember) => {
      try {
        const [{ doc, serverTimestamp, writeBatch }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        const batch = writeBatch(db);
        batch.update(doc(db, 'team_members', a.id), { order: b.order, updatedAt: serverTimestamp() });
        batch.update(doc(db, 'team_members', b.id), { order: a.order, updatedAt: serverTimestamp() });
        await batch.commit();
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, 'team_members');
      }
    },
    [revalidateServerSeoCache]
  );

  const saveGalleryItem = useCallback(
    async (item: GalleryItem) => {
      const { id, ...rawData } = item;
      const data = { ...rawData };
      if (data.framing) data.framing = normalizeMediaFraming(data.framing);
      else delete data.framing;
      const targetId = id || `gal_${Date.now()}`;
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'gallery_items', targetId), { ...data, updatedAt: serverTimestamp() });
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `gallery_items/${targetId}`);
      }
    },
    [revalidateServerSeoCache]
  );

  const deleteGalleryItem = useCallback(
    async (id: string) => {
      const target = gallery.find((g) => g.id === id);
      try {
        const [{ deleteDoc, doc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await deleteDoc(doc(db, 'gallery_items', id));
        if (target && (target.mediaId || target.imageUrl)) {
          await deleteMediaAssetIfUnusedRef.current?.(
            { mediaId: target.mediaId, url: target.imageUrl },
            undefined,
            { collection: 'gallery_items', id }
          );
        }
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `gallery_items/${id}`);
      }
    },
    [gallery, revalidateServerSeoCache]
  );

  const swapGalleryOrder = useCallback(
    async (a: GalleryItem, b: GalleryItem) => {
      try {
        const [{ doc, serverTimestamp, writeBatch }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        const batch = writeBatch(db);
        batch.update(doc(db, 'gallery_items', a.id), { order: b.order, updatedAt: serverTimestamp() });
        batch.update(doc(db, 'gallery_items', b.id), { order: a.order, updatedAt: serverTimestamp() });
        await batch.commit();
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, 'gallery_items');
      }
    },
    [revalidateServerSeoCache]
  );

  const saveTestimonial = useCallback(
    async (item: TestimonialItem) => {
      const { id, ...data } = item;
      const targetId = id || `test_${Date.now()}`;
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'testimonials', targetId), { ...data, updatedAt: serverTimestamp() });
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `testimonials/${targetId}`);
      }
    },
    [revalidateServerSeoCache]
  );

  const deleteTestimonial = useCallback(
    async (id: string) => {
      const target = testimonials.find((t) => t.id === id);
      try {
        const [{ deleteDoc, doc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await deleteDoc(doc(db, 'testimonials', id));
        if (target && (target.mediaId || target.imageUrl)) {
          await deleteMediaAssetIfUnusedRef.current?.(
            { mediaId: target.mediaId, url: target.imageUrl },
            undefined,
            { collection: 'testimonials', id }
          );
        }
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `testimonials/${id}`);
      }
    },
    [testimonials, revalidateServerSeoCache]
  );

  const removeSingleStoredObject = useCallback(
    async (storagePath: string | undefined) => {
      if (!storagePath) return;
      if (storagePath.startsWith('firestore-blob/')) {
        const blobId = storagePath.slice('firestore-blob/'.length);
        if (/^[a-zA-Z0-9_-]{4,128}$/.test(blobId)) {
          try {
            const [{ collection, deleteDoc, doc, getDocs, writeBatch }, db] = await Promise.all([
              import('firebase/firestore'),
              getFirebaseDb(),
            ]);
            const chunksSnap = await getDocs(collection(db, 'media_blobs', blobId, 'chunks'));
            for (let i = 0; i < chunksSnap.docs.length; i += 200) {
              const batch = writeBatch(db);
              chunksSnap.docs.slice(i, i + 200).forEach((chunkDoc) => batch.delete(chunkDoc.ref));
              await batch.commit();
            }
            await deleteDoc(doc(db, 'media_blobs', blobId));
          } catch {
            // Non-blocking blob cleanup
          }
          try {
            const token = await getAuthToken();
            if (token) {
              await fetch('/api/admin/delete-media', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ storagePath }),
              });
            }
          } catch {
            // Non-blocking server cache eviction
          }
        }
        return;
      }

      if (storagePath.startsWith('uploads/')) {
        const token = await getAuthToken();
        if (!token) return;
        const resp = await fetch('/api/admin/delete-media', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ storagePath }),
        });
        if (!resp.ok) {
          console.warn('Hostinger media deletion returned non-OK status:', resp.status, storagePath);
        }
        return;
      }

      try {
        const [{ deleteObject, ref }, storage] = await Promise.all([
          import('firebase/storage'),
          getFirebaseStorage(),
        ]);
        await deleteObject(ref(storage, storagePath));
      } catch {
        // Ignore missing legacy Firebase Storage object
      }
    },
    [getAuthToken]
  );

  const removeStoredMediaFile = useCallback(
    async (storagePath: string | undefined, thumbnailStoragePath?: string) => {
      await removeSingleStoredObject(storagePath);
      if (thumbnailStoragePath && thumbnailStoragePath !== storagePath) {
        await removeSingleStoredObject(thumbnailStoragePath);
      }
    },
    [removeSingleStoredObject]
  );

  const postBinaryWithXhr = (
    targetUrl: string,
    body: File | Blob,
    headers: Record<string, string>,
    onProgress?: (percent: number) => void
  ): Promise<{ url: string; storagePath: string; sizeBytes?: number }> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', targetUrl, true);
      for (const [k, v] of Object.entries(headers)) {
        xhr.setRequestHeader(k, v);
      }
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          const pct = Math.round((ev.loaded / ev.total) * 85);
          onProgress?.(Math.min(85, Math.max(5, pct)));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const parsed = JSON.parse(xhr.responseText || '{}') as {
              url?: string;
              storagePath?: string;
              sizeBytes?: number;
            };
            if (!parsed.url || !parsed.storagePath) {
              reject(new Error('Hostinger upload response did not return a valid file path.'));
              return;
            }
            resolve({
              url: parsed.url,
              storagePath: parsed.storagePath,
              sizeBytes: parsed.sizeBytes,
            });
          } catch {
            reject(new Error('Invalid JSON response from Hostinger upload endpoint.'));
          }
        } else {
          let errMsg = `Upload failed with HTTP ${xhr.status}`;
          try {
            const errJson = JSON.parse(xhr.responseText || '{}') as { error?: string };
            if (errJson.error) errMsg = errJson.error;
          } catch {
            // Keep default HTTP status message
          }
          reject(new Error(errMsg));
        }
      };
      xhr.onerror = () => reject(new Error('Network error while uploading photograph to Hostinger server.'));
      xhr.send(body);
    });
  };

  const uploadBinaryToHostingerStorage = useCallback(
    async (
      file: File | Blob,
      category: string,
      filename: string,
      mimeType: string,
      isThumbnail: boolean,
      uniquePrefix: string,
      onProgress?: (percent: number) => void
    ): Promise<{ url: string; storagePath: string }> => {
      const token = await getAuthToken();
      if (!token) {
        throw new Error('Your administrator session expired. Please sign in again.');
      }

      const params = new URLSearchParams({
        category,
        filename,
        isThumbnail: isThumbnail ? 'true' : 'false',
        uniquePrefix,
      });

      return postBinaryWithXhr(
        `/api/admin/media/hostinger-upload?${params.toString()}`,
        file,
        {
          'Content-Type': mimeType,
          Authorization: `Bearer ${token}`,
        },
        onProgress
      );
    },
    [getAuthToken]
  );

  const storeProcessedMedia = useCallback(
    async (
      processed: ProcessedMediaResult,
      category: string,
      onProgress?: (percent: number) => void
    ): Promise<{
      url: string;
      storagePath: string;
      thumbnailUrl?: string;
      thumbnailStoragePath?: string;
      storageProvider: 'hostinger-storage';
    }> => {
      const { auth } = await getFirebaseAuth();
      if (!auth.currentUser || !isAdmin) {
        throw new Error('Your administrator session expired. Please sign in again.');
      }

      if (processed.mediaType === 'video') {
        throw new Error(
          "Showcase videos must be hosted on YouTube and added via 'Add YouTube Link' rather than uploaded to Hostinger disk storage."
        );
      }

      const providerMode =
        storageStatus === 'checking' ? await checkCloudStorageStatus() : storageStatus;
      if (providerMode !== 'hostinger-storage') {
        throw new Error(
          hostingerStorageStatus?.reason ||
            'Hostinger persistent photograph storage directory is not writable on the server.'
        );
      }

      const cleanCategory =
        (category || 'General')
          .replace(/[^a-zA-Z0-9_-]/g, ' ')
          .trim()
          .slice(0, 60) || 'General';
      const safeName = (processed.file.name.split(/[/\\]/).pop() || 'photo.jpg')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120);
      const uniquePrefix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      let storagePath = '';
      let thumbnailStoragePath: string | undefined;
      try {
        const uploadedMain = await uploadBinaryToHostingerStorage(
          processed.file,
          cleanCategory,
          safeName,
          processed.mimeType,
          false,
          uniquePrefix,
          onProgress
        );
        storagePath = uploadedMain.storagePath;

        let thumbnailUrl: string | undefined;
        if (processed.thumbnailFile) {
          const thumbName = (processed.thumbnailFile.name.split(/[/\\]/).pop() || 'thumb.webp')
            .replace(/[^a-zA-Z0-9._-]/g, '_')
            .slice(0, 120);
          try {
            const uploadedThumb = await uploadBinaryToHostingerStorage(
              processed.thumbnailFile,
              cleanCategory,
              thumbName,
              processed.thumbnailFile.type || 'image/webp',
              true,
              uniquePrefix
            );
            thumbnailUrl = uploadedThumb.url;
            thumbnailStoragePath = uploadedThumb.storagePath;
          } catch {
            thumbnailUrl = undefined;
            thumbnailStoragePath = undefined;
          }
        }

        onProgress?.(92);
        await verifyMediaUrl(uploadedMain.url, 'image');
        onProgress?.(96);
        return {
          url: uploadedMain.url,
          storagePath: uploadedMain.storagePath,
          thumbnailUrl,
          thumbnailStoragePath,
          storageProvider: 'hostinger-storage',
        };
      } catch (err) {
        if (storagePath || thumbnailStoragePath) {
          await removeStoredMediaFile(storagePath, thumbnailStoragePath);
        }
        throw err;
      }
    },
    [
      isAdmin,
      storageStatus,
      hostingerStorageStatus,
      checkCloudStorageStatus,
      uploadBinaryToHostingerStorage,
      removeStoredMediaFile,
    ]
  );

  const uploadMediaFiles = useCallback(
    async (
      files: File[],
      category: string,
      framing?: MediaFraming,
      onProgress?: (percent: number) => void
    ): Promise<MediaAsset[]> => {
      const uploaded: MediaAsset[] = [];
      const totalFiles = Math.max(1, files.length);

      const [{ processMediaFile }] = await Promise.all([import('../lib/mediaProcessor')]);
      const isBrandingLogo = category.trim().toLowerCase() === 'branding';

      const [{ addDoc, collection, serverTimestamp }, db] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseDb(),
      ]);

      for (let fileIdx = 0; fileIdx < files.length; fileIdx++) {
        const file = files[fileIdx];
        const processed = await processMediaFile(file, {
          optimizeBrandingLogo: isBrandingLogo,
        });
        const stored = await storeProcessedMedia(processed, category, (filePct) => {
          if (!onProgress) return;
          const overall = Math.round(((fileIdx + filePct / 100) / totalFiles) * 98);
          onProgress(Math.min(99, Math.max(1, overall)));
        });

        const assetPayload: Omit<MediaAsset, 'id'> = {
          filename: file.name.slice(0, 255),
          url: stored.url,
          storagePath: stored.storagePath,
          ...(stored.thumbnailUrl ? { thumbnailUrl: stored.thumbnailUrl } : {}),
          ...(stored.thumbnailStoragePath
            ? { thumbnailStoragePath: stored.thumbnailStoragePath }
            : {}),
          mimeType: processed.mimeType,
          mediaType: processed.mediaType,
          sizeBytes: processed.file.size,
          ...(processed.width ? { width: processed.width } : {}),
          ...(processed.height ? { height: processed.height } : {}),
          ...(processed.durationSec ? { durationSec: processed.durationSec } : {}),
          storageProvider: stored.storageProvider,
          category: category || 'General',
          altText: file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 240),
          ...(framing ? { framing: normalizeMediaFraming(framing) } : {}),
          usedIn: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        try {
          const docRef = await addDoc(collection(db, 'media_assets'), assetPayload);
          uploaded.push({ id: docRef.id, ...assetPayload });
        } catch (error) {
          await removeStoredMediaFile(stored.storagePath, stored.thumbnailStoragePath);
          handleFirestoreError(error, OperationType.CREATE, 'media_assets');
        }
      }

      onProgress?.(100);
      return uploaded;
    },
    [storeProcessedMedia, removeStoredMediaFile]
  );

  const addYouTubeVideoAsset = useCallback(
    async (params: {
      url: string;
      title?: string;
      category?: string;
      altText?: string;
      framing?: MediaFraming;
    }): Promise<MediaAsset> => {
      const { auth } = await getFirebaseAuth();
      if (!auth.currentUser || !isAdmin) {
        throw new Error('Admin authentication is required to add YouTube videos.');
      }
      const videoId = extractYouTubeVideoId(params.url);
      const canonicalUrl = normalizeYouTubeWatchUrl(params.url);
      if (!videoId || !canonicalUrl) {
        throw new Error(
          'Please enter a valid YouTube link (e.g. youtube.com/watch?v=... or youtu.be/...).'
        );
      }

      const thumbUrl = getYouTubeThumbnailUrl(canonicalUrl) || '';
      const filename =
        clampString(params.title?.trim() || '', 255) || `YouTube Video (${videoId})`;
      const altText = clampString(params.altText?.trim() || filename, 240);
      const category = clampString(params.category?.trim() || 'Gallery', 80) || 'Gallery';

      const [{ addDoc, collection, serverTimestamp }, db] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseDb(),
      ]);

      const assetPayload: Omit<MediaAsset, 'id'> = {
        filename,
        url: canonicalUrl,
        storagePath: '',
        ...(thumbUrl ? { thumbnailUrl: thumbUrl } : {}),
        mimeType: '',
        mediaType: 'video',
        sizeBytes: 0,
        category,
        altText,
        ...(params.framing ? { framing: normalizeMediaFraming(params.framing) } : {}),
        usedIn: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        const docRef = await addDoc(collection(db, 'media_assets'), assetPayload);
        return { id: docRef.id, ...assetPayload };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, 'media_assets');
        throw error;
      }
    },
    [isAdmin]
  );

  const replaceMediaFile = useCallback(
    async (
      asset: MediaAsset,
      newFile: File,
      onProgress?: (percent: number) => void
    ): Promise<MediaAsset> => {
      const [{ processMediaFile }] = await Promise.all([import('../lib/mediaProcessor')]);
      const isBrandingLogo = (asset.category || '').trim().toLowerCase() === 'branding';
      const processed = await processMediaFile(newFile, {
        optimizeBrandingLogo: isBrandingLogo,
      });
      const stored = await storeProcessedMedia(processed, asset.category || 'General', (pct) =>
        onProgress?.(Math.min(92, pct))
      );
      const newStoragePath = stored.storagePath;
      const newUrl = stored.url;

      const [{ doc, serverTimestamp, writeBatch }, db] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseDb(),
      ]);
      const batch = writeBatch(db);
      const assetUpdate: Record<string, unknown> = {
        filename: newFile.name.slice(0, 255),
        url: newUrl,
        storagePath: newStoragePath,
        mimeType: processed.mimeType,
        mediaType: processed.mediaType,
        sizeBytes: processed.file.size,
        storageProvider: stored.storageProvider,
        updatedAt: serverTimestamp(),
      };
      if (stored.thumbnailUrl) assetUpdate.thumbnailUrl = stored.thumbnailUrl;
      if (stored.thumbnailStoragePath) assetUpdate.thumbnailStoragePath = stored.thumbnailStoragePath;
      if (processed.width) assetUpdate.width = processed.width;
      if (processed.height) assetUpdate.height = processed.height;
      if (processed.durationSec) assetUpdate.durationSec = processed.durationSec;

      batch.update(doc(db, 'media_assets', asset.id), assetUpdate);

      // Propagate replacement URL & storagePath to every CMS entity currently referencing this media asset
      const settingsPatch: Partial<SiteSettings> = {};
      if (settings.logoMediaId === asset.id || settings.logoUrl === asset.url) {
        settingsPatch.logoMediaId = asset.id;
        settingsPatch.logoUrl = newUrl;
        settingsPatch.logoStoragePath = newStoragePath;
      }
      if (settings.faviconMediaId === asset.id || settings.faviconUrl === asset.url) {
        settingsPatch.faviconMediaId = asset.id;
        settingsPatch.faviconUrl = newUrl;
        settingsPatch.faviconStoragePath = newStoragePath;
      }
      if (settings.aboutImageMediaId === asset.id || settings.aboutImageUrl === asset.url) {
        settingsPatch.aboutImageMediaId = asset.id;
        settingsPatch.aboutImageUrl = newUrl;
        settingsPatch.aboutImageStoragePath = newStoragePath;
      }
      if (settings.ogImageMediaId === asset.id || settings.ogImageUrl === asset.url) {
        settingsPatch.ogImageMediaId = asset.id;
        settingsPatch.ogImageUrl = newUrl;
        settingsPatch.ogImageStoragePath = newStoragePath;
      }
      if (Object.keys(settingsPatch).length > 0) {
        const sanitized = sanitizeSiteSettingsPayload({ ...settings, ...settingsPatch });
        batch.set(doc(db, 'site_settings', 'main'), {
          ...sanitized,
          updatedAt: serverTimestamp(),
        });
      }

      for (const s of heroSlides) {
        if (s.mediaId === asset.id || s.imageUrl === asset.url) {
          batch.update(doc(db, 'hero_slides', s.id), {
            mediaId: asset.id,
            imageUrl: newUrl,
            updatedAt: serverTimestamp(),
          });
        }
      }
      for (const s of services) {
        if (s.mediaId === asset.id || s.imageUrl === asset.url) {
          batch.update(doc(db, 'services', s.id), {
            mediaId: asset.id,
            imageUrl: newUrl,
            updatedAt: serverTimestamp(),
          });
        }
      }
      for (const o of offers) {
        if (o.mediaId === asset.id || o.imageUrl === asset.url) {
          batch.update(doc(db, 'offers', o.id), {
            mediaId: asset.id,
            imageUrl: newUrl,
            updatedAt: serverTimestamp(),
          });
        }
      }
      for (const m of team) {
        if (m.mediaId === asset.id || m.imageUrl === asset.url) {
          batch.update(doc(db, 'team_members', m.id), {
            mediaId: asset.id,
            imageUrl: newUrl,
            updatedAt: serverTimestamp(),
          });
        }
      }
      for (const g of gallery) {
        if (g.mediaId === asset.id || g.imageUrl === asset.url) {
          batch.update(doc(db, 'gallery_items', g.id), {
            mediaId: asset.id,
            imageUrl: newUrl,
            ...(stored.thumbnailUrl ? { thumbnailUrl: stored.thumbnailUrl } : {}),
            mediaType: processed.mediaType,
            updatedAt: serverTimestamp(),
          });
        }
      }
      for (const t of testimonials) {
        if (t.mediaId === asset.id || t.imageUrl === asset.url) {
          batch.update(doc(db, 'testimonials', t.id), {
            mediaId: asset.id,
            imageUrl: newUrl,
            updatedAt: serverTimestamp(),
          });
        }
      }
      for (const p of products) {
        if (p.mediaId === asset.id || p.imageUrl === asset.url) {
          batch.update(doc(db, 'products', p.id), {
            mediaId: asset.id,
            imageUrl: newUrl,
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
        await revalidateServerSeoCache();
      } catch (error) {
        await removeStoredMediaFile(newStoragePath, stored.thumbnailStoragePath);
        handleFirestoreError(error, OperationType.WRITE, `media_assets/${asset.id}`);
      }

      // Only delete previous stored files AFTER the database batch update has succeeded (editors skip delete)
      if (adminRole !== 'editor' && asset.storagePath && asset.storagePath !== newStoragePath) {
        await removeStoredMediaFile(asset.storagePath, asset.thumbnailStoragePath);
      }
      onProgress?.(100);

      return {
        ...asset,
        filename: newFile.name,
        url: newUrl,
        storagePath: newStoragePath,
        thumbnailUrl: stored.thumbnailUrl,
        thumbnailStoragePath: stored.thumbnailStoragePath,
        mimeType: processed.mimeType,
        mediaType: processed.mediaType,
        sizeBytes: processed.file.size,
        width: processed.width,
        height: processed.height,
        durationSec: processed.durationSec,
        storageProvider: stored.storageProvider,
      };
    },
    [
      adminRole,
      settings,
      heroSlides,
      services,
      offers,
      products,
      team,
      gallery,
      testimonials,
      revalidateServerSeoCache,
      storeProcessedMedia,
      removeStoredMediaFile,
    ]
  );

  const updateMediaMetadata = useCallback(
    async (
      id: string,
      updates: { filename?: string; category: string; altText: string; framing?: MediaFraming }
    ) => {
      const existing = mediaAssets.find((m) => m.id === id);
      if (!existing) return;
      const { id: _ignoredId, ...existingData } = existing;
      const nextFilename =
        updates.filename !== undefined && updates.filename.trim()
          ? clampString(updates.filename.trim(), 255)
          : existingData.filename;
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        const nextPayload: Omit<MediaAsset, 'id'> = {
          ...existingData,
          filename: nextFilename,
          category: clampString(updates.category, 80) || existingData.category,
          altText: clampString(updates.altText, 240),
          updatedAt: serverTimestamp(),
        };
        if (updates.framing) {
          nextPayload.framing = normalizeMediaFraming(updates.framing);
        } else if (existingData.framing) {
          nextPayload.framing = normalizeMediaFraming(existingData.framing);
        } else {
          delete nextPayload.framing;
        }
        await setDoc(doc(db, 'media_assets', id), nextPayload);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `media_assets/${id}`);
      }
    },
    [mediaAssets]
  );

  const deleteMediaAsset = useCallback(
    async (
      asset: MediaAsset,
      options?: { detachReferences?: boolean }
    ): Promise<{ detachedCount: number; hiddenCount: number }> => {
      let detachedCount = 0;
      let hiddenCount = 0;

      const [{ deleteDoc, deleteField, doc, serverTimestamp, writeBatch }, db] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseDb(),
      ]);

      if (options?.detachReferences) {
        const batch = writeBatch(db);
        let hasWrites = false;
        const matches = (mediaId?: string, url?: string, sp?: string) =>
          Boolean(
            (mediaId && mediaId === asset.id) ||
              (url && asset.url && url === asset.url) ||
              (sp && asset.storagePath && sp === asset.storagePath)
          );

        const settingsUpdates: Record<string, unknown> = {};
        const settingsPatch: Partial<SiteSettings> = {};
        if (matches(settings.logoMediaId, settings.logoUrl, settings.logoStoragePath)) {
          settingsUpdates.logoMediaId = '';
          settingsUpdates.logoUrl = '';
          settingsUpdates.logoStoragePath = '';
          settingsUpdates.logoFraming = deleteField();
          settingsPatch.logoMediaId = '';
          settingsPatch.logoUrl = '';
          settingsPatch.logoStoragePath = '';
          settingsPatch.logoFraming = undefined;
          detachedCount += 1;
        }
        if (matches(settings.faviconMediaId, settings.faviconUrl, settings.faviconStoragePath)) {
          settingsUpdates.faviconMediaId = '';
          settingsUpdates.faviconUrl = '';
          settingsUpdates.faviconStoragePath = '';
          settingsPatch.faviconMediaId = '';
          settingsPatch.faviconUrl = '';
          settingsPatch.faviconStoragePath = '';
          detachedCount += 1;
        }
        if (matches(settings.aboutImageMediaId, settings.aboutImageUrl, settings.aboutImageStoragePath)) {
          settingsUpdates.aboutImageMediaId = '';
          settingsUpdates.aboutImageUrl = '';
          settingsUpdates.aboutImageStoragePath = '';
          settingsUpdates.aboutImageFraming = deleteField();
          settingsPatch.aboutImageMediaId = '';
          settingsPatch.aboutImageUrl = '';
          settingsPatch.aboutImageStoragePath = '';
          settingsPatch.aboutImageFraming = undefined;
          detachedCount += 1;
        }
        if (matches(settings.ogImageMediaId, settings.ogImageUrl, settings.ogImageStoragePath)) {
          settingsUpdates.ogImageMediaId = '';
          settingsUpdates.ogImageUrl = '';
          settingsUpdates.ogImageStoragePath = '';
          settingsPatch.ogImageMediaId = '';
          settingsPatch.ogImageUrl = '';
          settingsPatch.ogImageStoragePath = '';
          detachedCount += 1;
        }
        if (Object.keys(settingsUpdates).length > 0) {
          batch.update(doc(db, 'site_settings', 'main'), {
            ...settingsUpdates,
            updatedAt: serverTimestamp(),
          });
          setSettings((prev) => {
            const nextSettings = { ...prev, ...settingsPatch };
            writeCachedSettingsSnapshot({ ...DEFAULT_SITE_SETTINGS, ...nextSettings });
            return nextSettings;
          });
          hasWrites = true;
        }

        for (const s of services) {
          if (matches(s.mediaId, s.imageUrl)) {
            batch.update(doc(db, 'services', s.id), {
              mediaId: '',
              imageUrl: '',
              framing: deleteField(),
              updatedAt: serverTimestamp(),
            });
            detachedCount += 1;
            hasWrites = true;
          }
        }
        for (const o of offers) {
          if (matches(o.mediaId, o.imageUrl)) {
            batch.update(doc(db, 'offers', o.id), {
              mediaId: '',
              imageUrl: '',
              framing: deleteField(),
              updatedAt: serverTimestamp(),
            });
            detachedCount += 1;
            hasWrites = true;
          }
        }
        for (const p of products) {
          if (matches(p.mediaId, p.imageUrl)) {
            batch.update(doc(db, 'products', p.id), {
              mediaId: '',
              imageUrl: '',
              framing: deleteField(),
              updatedAt: serverTimestamp(),
            });
            detachedCount += 1;
            hasWrites = true;
          }
        }
        for (const m of team) {
          if (matches(m.mediaId, m.imageUrl)) {
            batch.update(doc(db, 'team_members', m.id), {
              mediaId: '',
              imageUrl: '',
              framing: deleteField(),
              updatedAt: serverTimestamp(),
            });
            detachedCount += 1;
            hasWrites = true;
          }
        }
        for (const t of testimonials) {
          if (matches(t.mediaId, t.imageUrl)) {
            batch.update(doc(db, 'testimonials', t.id), {
              mediaId: '',
              imageUrl: '',
              updatedAt: serverTimestamp(),
            });
            detachedCount += 1;
            hasWrites = true;
          }
        }
        // Hero slides and gallery items require non-empty imageUrl in Firestore rules; hide them cleanly until replaced or deleted
        for (const s of heroSlides) {
          if (matches(s.mediaId, s.imageUrl)) {
            batch.update(doc(db, 'hero_slides', s.id), {
              mediaId: '',
              active: false,
              updatedAt: serverTimestamp(),
            });
            hiddenCount += 1;
            hasWrites = true;
          }
        }
        for (const g of gallery) {
          if (matches(g.mediaId, g.imageUrl)) {
            batch.update(doc(db, 'gallery_items', g.id), {
              mediaId: '',
              published: false,
              updatedAt: serverTimestamp(),
            });
            hiddenCount += 1;
            hasWrites = true;
          }
        }

        if (hasWrites) {
          try {
            await batch.commit();
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, `media_assets/${asset.id}`);
          }
        }
      }

      if (asset.id === 'media_svc_ai_content' && typeof window !== 'undefined') {
        window.localStorage.setItem('amani_deleted_media_svc_ai_content', '1');
      }

      try {
        await removeStoredMediaFile(asset.storagePath, asset.thumbnailStoragePath);
      } catch {
        // Continue deleting metadata record even if remote storage file was already missing
      }

      try {
        await deleteDoc(doc(db, 'media_assets', asset.id));
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `media_assets/${asset.id}`);
      }

      return { detachedCount, hiddenCount };
    },
    [
      settings,
      heroSlides,
      services,
      offers,
      products,
      team,
      gallery,
      testimonials,
      removeStoredMediaFile,
      revalidateServerSeoCache,
    ]
  );

  const deleteMediaAssetIfUnused = useCallback(
    async (
      target: { mediaId?: string; url?: string; storagePath?: string },
      nextSettingsSnapshot?: SiteSettings,
      exclude?: {
        collection:
          | 'hero_slides'
          | 'services'
          | 'offers'
          | 'products'
          | 'team_members'
          | 'gallery_items'
          | 'testimonials';
        id: string;
      }
    ) => {
      if (adminRole === 'editor') return;
      const targetId = target.mediaId || '';
      const targetUrl = target.url || '';
      const targetPath = target.storagePath || '';
      if (!targetId && !targetUrl && !targetPath) return;

      const asset = mediaAssets.find(
        (m) =>
          (targetId && m.id === targetId) ||
          (targetUrl && m.url === targetUrl) ||
          (targetPath && m.storagePath === targetPath)
      );

      const resolvedStoragePath = asset?.storagePath || targetPath;
      const isUserUploaded =
        resolvedStoragePath.startsWith('firestore-blob/') ||
        resolvedStoragePath.startsWith('uploads/') ||
        resolvedStoragePath.startsWith('amani-studio/');
      if (!isUserUploaded) return;

      const activeSettings = nextSettingsSnapshot || settings;
      const matchesTarget = (id?: string, url?: string, sp?: string) =>
        Boolean(
          (targetId && id && id === targetId) ||
            (targetUrl && url && url === targetUrl) ||
            (resolvedStoragePath && sp && sp === resolvedStoragePath)
        );

      const stillReferencedInSettings =
        matchesTarget(activeSettings.logoMediaId, activeSettings.logoUrl, activeSettings.logoStoragePath) ||
        matchesTarget(activeSettings.faviconMediaId, activeSettings.faviconUrl, activeSettings.faviconStoragePath) ||
        matchesTarget(activeSettings.aboutImageMediaId, activeSettings.aboutImageUrl, activeSettings.aboutImageStoragePath) ||
        matchesTarget(activeSettings.ogImageMediaId, activeSettings.ogImageUrl, activeSettings.ogImageStoragePath);

      if (stillReferencedInSettings) return;

      const isExcluded = (col: NonNullable<typeof exclude>['collection'], id: string) =>
        Boolean(exclude && exclude.collection === col && exclude.id === id);

      const stillReferencedInCollections =
        heroSlides.some((s) => !isExcluded('hero_slides', s.id) && matchesTarget(s.mediaId, s.imageUrl)) ||
        services.some((s) => !isExcluded('services', s.id) && matchesTarget(s.mediaId, s.imageUrl)) ||
        offers.some((o) => !isExcluded('offers', o.id) && matchesTarget(o.mediaId, o.imageUrl)) ||
        products.some((p) => !isExcluded('products', p.id) && matchesTarget(p.mediaId, p.imageUrl)) ||
        team.some((m) => !isExcluded('team_members', m.id) && matchesTarget(m.mediaId, m.imageUrl)) ||
        gallery.some((g) => !isExcluded('gallery_items', g.id) && matchesTarget(g.mediaId, g.imageUrl)) ||
        testimonials.some((t) => !isExcluded('testimonials', t.id) && matchesTarget(t.mediaId, t.imageUrl));

      if (stillReferencedInCollections) return;

      try {
        await removeStoredMediaFile(resolvedStoragePath, asset?.thumbnailStoragePath);
      } catch {
        // Non-blocking storage cleanup
      }
      if (asset) {
        try {
          const [{ deleteDoc, doc }, db] = await Promise.all([
            import('firebase/firestore'),
            getFirebaseDb(),
          ]);
          await deleteDoc(doc(db, 'media_assets', asset.id));
        } catch {
          // Non-blocking cleanup after replacement or deletion
        }
      }
    },
    [
      adminRole,
      mediaAssets,
      settings,
      heroSlides,
      services,
      offers,
      products,
      team,
      gallery,
      testimonials,
      removeStoredMediaFile,
    ]
  );

  useEffect(() => {
    deleteMediaAssetIfUnusedRef.current = deleteMediaAssetIfUnused;
  }, [deleteMediaAssetIfUnused]);

  const deleteHeroSlide = useCallback(
    async (id: string) => {
      const target = heroSlides.find((s) => s.id === id);
      try {
        const [{ deleteDoc, doc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await deleteDoc(doc(db, 'hero_slides', id));
        if (target && (target.mediaId || target.imageUrl)) {
          await deleteMediaAssetIfUnused(
            { mediaId: target.mediaId, url: target.imageUrl },
            undefined,
            { collection: 'hero_slides', id }
          );
        }
        await revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `hero_slides/${id}`);
      }
    },
    [heroSlides, deleteMediaAssetIfUnused, revalidateServerSeoCache]
  );

  const updateBookingStatus = useCallback(
    async (id: string, status: BookingStatus, adminNotes?: string) => {
      const target = bookings.find((b) => b.id === id);
      if (!target) return;
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'bookings', id), {
          fullName: target.fullName,
          email: target.email,
          phone: target.phone,
          service: target.service,
          eventDate: target.eventDate,
          preferredTime: target.preferredTime || '',
          location: target.location,
          budget: target.budget || '',
          details: target.details || '',
          status,
          adminNotes: adminNotes !== undefined ? adminNotes : target.adminNotes || '',
          createdAt: target.createdAt,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `bookings/${id}`);
      }
    },
    [bookings]
  );

  const deleteBooking = useCallback(async (id: string) => {
    try {
      const [{ deleteDoc, doc }, db] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseDb(),
      ]);
      await deleteDoc(doc(db, 'bookings', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `bookings/${id}`);
    }
  }, []);

  const saveProduct = useCallback(
    async (product: ProductItem) => {
      const { id, ...rawData } = product;
      const targetId = id || `prod_${Date.now()}`;
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        const data: Record<string, unknown> = {
          name: clampString(rawData.name, 140).trim(),
          category: clampString(rawData.category, 80).trim(),
          shortDescription: clampString(rawData.shortDescription, 400).trim(),
          specs: Array.isArray(rawData.specs)
            ? rawData.specs.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
            : [],
          price: Math.max(0, Number(rawData.price) || 0),
          inStock: Boolean(rawData.inStock),
          mediaId: clampString(rawData.mediaId, 128),
          imageUrl: clampString(rawData.imageUrl, 1500),
          altText: clampString(rawData.altText, 200),
          published: Boolean(rawData.published),
          order: Number.isFinite(Number(rawData.order)) ? Number(rawData.order) : 1,
          updatedAt: serverTimestamp(),
        };
        if (
          rawData.compareAtPrice !== undefined &&
          Number.isFinite(Number(rawData.compareAtPrice)) &&
          Number(rawData.compareAtPrice) > 0
        ) {
          data.compareAtPrice = Number(rawData.compareAtPrice);
        }
        if (
          rawData.stockQuantity !== undefined &&
          Number.isFinite(Number(rawData.stockQuantity)) &&
          Number(rawData.stockQuantity) >= 0
        ) {
          data.stockQuantity = Math.round(Number(rawData.stockQuantity));
        }
        if (rawData.framing) {
          data.framing = normalizeMediaFraming(rawData.framing);
        }
        await setDoc(doc(db, 'products', targetId), data);
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `products/${targetId}`);
      }
    },
    [revalidateServerSeoCache]
  );

  const deleteProduct = useCallback(
    async (id: string) => {
      const target = products.find((p) => p.id === id);
      try {
        const [{ deleteDoc, doc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await deleteDoc(doc(db, 'products', id));
        if (target && (target.mediaId || target.imageUrl)) {
          await deleteMediaAssetIfUnusedRef.current?.(
            { mediaId: target.mediaId, url: target.imageUrl },
            undefined,
            { collection: 'products', id }
          );
        }
        void revalidateServerSeoCache();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `products/${id}`);
      }
    },
    [products, revalidateServerSeoCache]
  );

  const updateProductOrderStatus = useCallback(
    async (id: string, status: ProductOrderStatus, adminNotes?: string) => {
      const target = productOrders.find((o) => o.id === id);
      if (!target) return;
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'product_orders', id), {
          customerName: target.customerName,
          email: target.email,
          phone: target.phone,
          fulfillmentMethod: target.fulfillmentMethod,
          deliveryAddress: target.deliveryAddress || '',
          notes: target.notes || '',
          items: target.items,
          totalAmount: target.totalAmount,
          status,
          adminNotes: adminNotes !== undefined ? adminNotes : target.adminNotes || '',
          createdAt: target.createdAt,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `product_orders/${id}`);
      }
    },
    [productOrders]
  );

  const deleteProductOrder = useCallback(async (id: string) => {
    try {
      const [{ deleteDoc, doc }, db] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseDb(),
      ]);
      await deleteDoc(doc(db, 'product_orders', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `product_orders/${id}`);
    }
  }, []);

  const updateContactStatus = useCallback(
    async (id: string, status: MessageStatus) => {
      const target = contactMessages.find((m) => m.id === id);
      if (!target) return;
      try {
        const [{ doc, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'contact_messages', id), {
          fullName: target.fullName,
          email: target.email,
          phone: target.phone || '',
          subject: target.subject,
          message: target.message,
          status,
          createdAt: target.createdAt,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `contact_messages/${id}`);
      }
    },
    [contactMessages]
  );

  const deleteContactMessage = useCallback(async (id: string) => {
    try {
      const [{ deleteDoc, doc }, db] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseDb(),
      ]);
      await deleteDoc(doc(db, 'contact_messages', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `contact_messages/${id}`);
    }
  }, []);

  const deleteSubscriber = useCallback(async (id: string) => {
    try {
      const [{ deleteDoc, doc }, db] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseDb(),
      ]);
      await deleteDoc(doc(db, 'newsletter_subscribers', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `newsletter_subscribers/${id}`);
    }
  }, []);

  const addAdminUser = useCallback(
    async (email: string, name: string, role: AdminRole) => {
      if (adminRole !== 'owner') {
        throw new Error('Only the primary studio owner can add or modify administrator accounts.');
      }
      const normalized = email.trim().toLowerCase();
      const safeRole: AdminRole = isBootstrapOwnerEmail(normalized)
        ? role
        : role === 'editor'
          ? 'editor'
          : 'admin';
      try {
        const [{ doc, serverTimestamp, setDoc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await setDoc(doc(db, 'admin_emails', normalized), {
          email: normalized,
          name: name.trim() || normalized,
          role: safeRole,
          addedBy: user?.email || OWNER_EMAIL,
          addedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `admin_emails/${normalized}`);
      }
    },
    [adminRole, user]
  );

  const removeAdminUser = useCallback(
    async (emailId: string) => {
      if (adminRole !== 'owner') {
        throw new Error('Only the primary studio owner can revoke administrator accounts.');
      }
      if (isBootstrapOwnerEmail(emailId)) {
        throw new Error('Primary owner account cannot be removed.');
      }
      try {
        const [{ deleteDoc, doc }, db] = await Promise.all([
          import('firebase/firestore'),
          getFirebaseDb(),
        ]);
        await deleteDoc(doc(db, 'admin_emails', emailId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `admin_emails/${emailId}`);
      }
    },
    [adminRole]
  );

  const value: CmsContextValue = {
    loading,
    authReady,
    user,
    isAdmin,
    adminRole,
    adminCheckPending,
    storageStatus,
    hostingerStorageStatus,
    cmsError,
    isSeeded,
    settings,
    heroSlides,
    services,
    offers,
    products,
    team,
    gallery,
    testimonials,
    mediaAssets,
    mediaUsageMap,
    bookings,
    productOrders,
    contactMessages,
    subscribers,
    adminUsers,
    preselectedService,
    setPreselectedService,
    signInWithGoogle,
    logoutAdmin,
    ensureSeeded,
    checkCloudStorageStatus,
    verifyHostingerStorage,
    saveSiteSettings,
    saveHeroSlide,
    deleteHeroSlide,
    saveService,
    deleteService,
    saveOffer,
    deleteOffer,
    saveProduct,
    deleteProduct,
    saveTeamMember,
    deleteTeamMember,
    swapTeamOrder,
    saveGalleryItem,
    deleteGalleryItem,
    swapGalleryOrder,
    saveTestimonial,
    deleteTestimonial,
    uploadMediaFiles,
    addYouTubeVideoAsset,
    replaceMediaFile,
    updateMediaMetadata,
    deleteMediaAsset,
    deleteMediaAssetIfUnused,
    updateBookingStatus,
    deleteBooking,
    updateProductOrderStatus,
    deleteProductOrder,
    updateContactStatus,
    deleteContactMessage,
    deleteSubscriber,
    addAdminUser,
    removeAdminUser,
    ensureAdminAuth,
    getAuthToken,
  };

  return <CmsContext.Provider value={value}>{children}</CmsContext.Provider>;
}

export function useCms() {
  const ctx = useContext(CmsContext);
  if (!ctx) throw new Error('useCms must be used inside CmsProvider');
  return ctx;
}
