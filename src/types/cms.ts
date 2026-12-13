export interface NavLinkItem {
  id: string;
  label: string;
  href: string;
  visible: boolean;
}

export interface SocialLinkItem {
  id: string;
  platform: 'YouTube' | 'Instagram' | 'Facebook' | 'TikTok' | string;
  url: string;
  handle?: string;
  enabled: boolean;
}

export type MediaFitMode = 'cover' | 'contain';
export type MediaOrientation = 'auto' | 'landscape' | 'portrait' | 'square';

export interface MediaFraming {
  fitMode: MediaFitMode;
  orientation: MediaOrientation;
  focusX: number;
  focusY: number;
  zoom: number;
}

export interface SiteSettings {
  companyName: string;
  tagline: string;
  logoMediaId: string;
  logoUrl: string;
  logoStoragePath?: string;
  logoFraming?: MediaFraming;
  faviconMediaId: string;
  faviconUrl: string;
  faviconStoragePath?: string;
  announcementEnabled: boolean;
  announcementText: string;
  announcementLinkText: string;
  announcementLinkHref: string;
  navLinks: NavLinkItem[];
  heroIntervalMs: number;
  aboutHeading: string;
  aboutDescription: string;
  aboutServicesSummary: string;
  aboutImageMediaId: string;
  aboutImageUrl: string;
  aboutImageStoragePath?: string;
  aboutImageAlt: string;
  aboutImageFraming?: MediaFraming;
  socialLinks: SocialLinkItem[];
  contactEmail: string;
  contactPhone: string;
  whatsappNumber: string;
  physicalAddress: string;
  serviceArea: string;
  footerDescription: string;
  copyrightText: string;
  privacyPolicyContent: string;
  termsContent: string;
  currencyCode: string;
  currencySymbol: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  ogImageMediaId: string;
  ogImageUrl: string;
  ogImageStoragePath?: string;
  googleAnalyticsId: string;
  googleSearchConsoleCode: string;
  adminNotifyEmail: string;
  notifyOnNewBooking: boolean;
  sendCustomerAckEmail: boolean;
  updatedAt?: unknown;
}

export interface HeroSlide {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  ctaText: string;
  ctaHref: string;
  mediaId: string;
  imageUrl: string;
  altText: string;
  framing?: MediaFraming;
  active: boolean;
  updatedAt?: unknown;
}

export interface ServiceVideoItem {
  id: string;
  title: string;
  url: string;
  episodeLabel?: string;
  description?: string;
  published?: boolean;
}

export interface ServiceItem {
  id: string;
  slug: string;
  title: string;
  shortSummary: string;
  fullDescription: string;
  deliverables: string[];
  startingPrice: number;
  mediaId: string;
  imageUrl: string;
  altText: string;
  framing?: MediaFraming;
  youtubeVideos?: ServiceVideoItem[];
  seoTitle: string;
  seoDescription: string;
  order: number;
  published: boolean;
  updatedAt?: unknown;
}

export interface PromotionalOffer {
  id: string;
  title: string;
  description: string;
  originalPrice: number;
  discountedPrice: number;
  discountPercent: number;
  expiresAt: string;
  ctaText: string;
  mediaId: string;
  imageUrl: string;
  altText: string;
  framing?: MediaFraming;
  published: boolean;
  order: number;
  updatedAt?: unknown;
}

export type BookingStatus = 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';

export interface BookingRequest {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  service: string;
  eventDate: string;
  preferredTime: string;
  location: string;
  budget: string;
  details: string;
  status: BookingStatus;
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  bio: string;
  mediaId: string;
  imageUrl: string;
  altText: string;
  framing?: MediaFraming;
  instagramUrl: string;
  linkedinUrl: string;
  twitterUrl: string;
  order: number;
  updatedAt?: unknown;
}

export interface GalleryItem {
  id: string;
  title: string;
  category: string;
  caption: string;
  mediaType: 'image' | 'video';
  mediaId: string;
  imageUrl: string;
  thumbnailUrl?: string;
  altText: string;
  framing?: MediaFraming;
  featured: boolean;
  published?: boolean;
  order: number;
  updatedAt?: unknown;
}

export interface TestimonialItem {
  id: string;
  clientName: string;
  role: string;
  organization: string;
  quote: string;
  outcome: string;
  mediaId: string;
  imageUrl: string;
  published: boolean;
  order: number;
  updatedAt?: unknown;
}

export interface MediaAsset {
  id: string;
  filename: string;
  url: string;
  storagePath: string;
  thumbnailUrl?: string;
  thumbnailStoragePath?: string;
  mimeType: string;
  mediaType: 'image' | 'video';
  sizeBytes: number;
  width?: number;
  height?: number;
  durationSec?: number;
  storageProvider?:
    | 'hostinger-storage'
    | 'cloudflare-r2'
    | 'firebase-storage'
    | 'firestore-blob'
    | 'static';
  category: string;
  altText: string;
  framing?: MediaFraming;
  usedIn: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MessageStatus = 'Unread' | 'Read' | 'Replied';

export interface ContactMessage {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  status: MessageStatus;
  createdAt?: unknown;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  name: string;
  consent: boolean;
  source: string;
  createdAt?: unknown;
}

export type AdminRole = 'owner' | 'admin' | 'editor';

export interface AdminUserRecord {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  addedBy: string;
  addedAt?: unknown;
}

export interface EmailProviderStatus {
  configured: boolean;
  provider: 'hostinger' | 'smtp' | 'none';
  fromAddress: string | null;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasPassword: boolean;
  reason?: string;
}

export interface HostingerStorageStatus {
  configured: boolean;
  writable: boolean;
  provider: 'hostinger-storage' | 'none';
  explicitlyConfigured: boolean;
  insideDeploymentDir: boolean;
  storageLocationHint: string;
  persistenceWarning?: string;
  reason?: string;
}

export interface R2ProviderStatus {
  configured: boolean;
  provider: 'cloudflare-r2' | 'none';
  bucketName: string;
  publicBaseUrl: string;
  endpoint: string;
  hasAccountId: boolean;
  hasAccessKey: boolean;
  hasSecretKey: boolean;
  reason?: string;
}

export interface ProductItem {
  id: string;
  name: string;
  category: string;
  shortDescription: string;
  specs: string[];
  price: number;
  compareAtPrice?: number;
  inStock: boolean;
  stockQuantity?: number;
  mediaId: string;
  imageUrl: string;
  altText: string;
  framing?: MediaFraming;
  published: boolean;
  order: number;
  updatedAt?: unknown;
}

export type ProductOrderStatus = 'Pending' | 'Confirmed' | 'Ready' | 'Completed' | 'Cancelled';

export interface ProductOrderLineItem {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

export interface ProductOrder {
  id: string;
  customerName: string;
  email: string;
  phone: string;
  fulfillmentMethod: 'Studio Pickup' | 'Delivery';
  deliveryAddress: string;
  notes: string;
  items: ProductOrderLineItem[];
  totalAmount: number;
  status: ProductOrderStatus;
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
