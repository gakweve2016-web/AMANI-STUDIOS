import { APP_ROUTES, getServiceDetailPath } from './routes';
import { DEFAULT_PRODUCTS, DEFAULT_SERVICES, DEFAULT_SITE_SETTINGS } from './seedData';
import {
  resolveSocialProfileUrls,
  resolveStudioAddress,
  resolveStudioEmail,
  resolveStudioPhone,
} from './studioIdentity';
import { isConfiguredContactValue } from './validation';
import type { ProductItem, ServiceItem, SiteSettings } from '../types/cms';
import type { NavigatorModelContext, WebMcpToolDescriptor } from '../types/webmcp';

export interface WebMcpStudioSnapshot {
  settings: SiteSettings;
  services: ServiceItem[];
  products: ProductItem[];
  origin?: string;
  onNavigate?: (path: string) => void;
  onPrefillService?: (serviceLabel: string) => void;
}

const DEFAULT_SNAPSHOT: WebMcpStudioSnapshot = {
  settings: DEFAULT_SITE_SETTINGS,
  services: DEFAULT_SERVICES,
  products: DEFAULT_PRODUCTS,
};

let currentSnapshotGetter: () => WebMcpStudioSnapshot = () => DEFAULT_SNAPSHOT;
const registeredOnContext: WeakSet<object> = new WeakSet();
let lifecycleListenersAttached = false;

export function setWebMcpSnapshotGetter(getter: () => WebMcpStudioSnapshot): void {
  currentSnapshotGetter = getter;
}

export function buildAmaniWebMcpTools(
  getSnapshot: () => WebMcpStudioSnapshot = () => currentSnapshotGetter()
): WebMcpToolDescriptor[] {
  const resolveOrigin = (snap: WebMcpStudioSnapshot) => {
    if (snap.origin) return snap.origin.replace(/\/+$/, '');
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return 'https://amanistudios.live';
  };

  return [
    {
      name: 'get_studio_info',
      description:
        'Get official Amani Studio profile, contact email, telephone, address, service area, social profiles, and key navigation routes.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      execute: () => {
        const snap = getSnapshot();
        const origin = resolveOrigin(snap);
        const studioEmail = resolveStudioEmail(snap.settings);
        const studioPhone = resolveStudioPhone(snap.settings);
        const studioAddress = resolveStudioAddress(snap.settings);
        return {
          name: snap.settings.companyName || 'Amani Studio',
          tagline: snap.settings.tagline,
          description: snap.settings.aboutDescription,
          email: studioEmail,
          ...(studioPhone ? { phone: studioPhone } : {}),
          address: studioAddress.formatted,
          addressDetails: {
            ...(studioAddress.streetAddress ? { streetAddress: studioAddress.streetAddress } : {}),
            addressLocality: studioAddress.addressLocality,
            addressCountry: studioAddress.addressCountry,
          },
          ...(isConfiguredContactValue(snap.settings.serviceArea)
            ? { serviceArea: snap.settings.serviceArea }
            : {}),
          currency: snap.settings.currencyCode || 'RWF',
          pages: {
            home: `${origin}${APP_ROUTES.HOME}`,
            about: `${origin}${APP_ROUTES.ABOUT}`,
            contact: `${origin}${APP_ROUTES.CONTACT}`,
            privacy: `${origin}${APP_ROUTES.PRIVACY}`,
            terms: `${origin}${APP_ROUTES.TERMS}`,
          },
          sameAs: resolveSocialProfileUrls(snap.settings.socialLinks),
        };
      },
    },
    {
      name: 'list_studio_services',
      description:
        'List published creative production services (photography, videography, events, sound, livestreaming, podcasting, promotional print, AI content) with pricing and links.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Optional keyword filter to narrow matching studio services.',
          },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      execute: (args) => {
        const snap = getSnapshot();
        const origin = resolveOrigin(snap);
        const q = typeof args?.query === 'string' ? args.query.trim().toLowerCase() : '';
        const services = (snap.services || [])
          .filter((s) => s.published !== false)
          .filter((s) =>
            q
              ? s.title.toLowerCase().includes(q) ||
                s.shortSummary.toLowerCase().includes(q) ||
                s.slug.toLowerCase().includes(q)
              : true
          )
          .map((s) => ({
            slug: s.slug,
            title: s.title,
            summary: s.shortSummary,
            startingPrice: s.startingPrice,
            currency: snap.settings.currencyCode || 'RWF',
            deliverables: s.deliverables,
            url: `${origin}${getServiceDetailPath(s.slug)}`,
          }));
        return { services, count: services.length };
      },
    },
    {
      name: 'list_equipment_products',
      description:
        'List studio cameras, microphones, wireless transmitters, tripods, and cinema lenses available in the Equipment Shop.',
      inputSchema: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            description: 'Optional category name (e.g., Cameras, Microphones, Tripods).',
          },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      execute: (args) => {
        const snap = getSnapshot();
        const cat = typeof args?.category === 'string' ? args.category.trim().toLowerCase() : '';
        const products = (snap.products || [])
          .filter((p) => p.published !== false)
          .filter((p) => (cat ? p.category.toLowerCase().includes(cat) : true))
          .map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            shortDescription: p.shortDescription,
            price: p.price,
            currency: snap.settings.currencyCode || 'RWF',
            inStock: p.inStock && p.stockQuantity !== 0,
            specs: p.specs,
          }));
        return { products, count: products.length };
      },
    },
    {
      name: 'navigate_to_page',
      description:
        'Navigate the browser to a public Amani Studio page or section (/ , /about, /contact, /privacy, /terms, /#booking, /#services, /#products).',
      inputSchema: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Target route or homepage section hash.',
          },
        },
        required: ['path'],
        additionalProperties: false,
      },
      execute: (args) => {
        const snap = getSnapshot();
        const raw = typeof args?.path === 'string' ? args.path.trim() : '/';
        const allowed = raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/admin');
        const target = allowed ? raw : '/';

        try {
          if (snap.onNavigate) {
            snap.onNavigate(target);
          } else if (typeof window !== 'undefined') {
            if (target.startsWith('/#') && window.location.pathname === '/') {
              const el = document.getElementById(target.slice(2));
              el?.scrollIntoView({ behavior: 'smooth' });
            } else {
              window.location.assign(target);
            }
          }
        } catch {
          // Ignore navigation errors in headless contexts
        }
        return { navigatedTo: target };
      },
    },
    {
      name: 'prefill_booking_inquiry',
      description:
        'Select a service discipline in the studio booking form and scroll to the booking section so the user can review and submit their dates.',
      inputSchema: {
        type: 'object',
        properties: {
          service: {
            type: 'string',
            description: 'Service name (e.g., Photography, Videography, Livestreaming, Podcast production).',
          },
        },
        required: ['service'],
        additionalProperties: false,
      },
      execute: (args) => {
        const snap = getSnapshot();
        const service =
          typeof args?.service === 'string' && args.service.trim()
            ? args.service.trim().slice(0, 120)
            : 'Photography';

        try {
          snap.onPrefillService?.(service);
          if (snap.onNavigate) {
            snap.onNavigate('/#booking');
          } else if (typeof document !== 'undefined') {
            document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
          }
        } catch {
          // Ignore scroll/navigation errors in headless contexts
        }
        return {
          status: 'prefilled',
          service,
          nextStep: 'Booking section opened for user review and date selection.',
        };
      },
    },
  ];
}

function collectModelContexts(explicitContext?: NavigatorModelContext | null): NavigatorModelContext[] {
  const contexts: NavigatorModelContext[] = [];
  const pushUnique = (ctx?: NavigatorModelContext | null) => {
    if (!ctx || typeof ctx !== 'object') return;
    if (!contexts.includes(ctx)) {
      contexts.push(ctx);
    }
  };

  pushUnique(explicitContext);
  if (typeof navigator !== 'undefined' && 'modelContext' in navigator) {
    pushUnique(navigator.modelContext);
  }
  if (typeof document !== 'undefined' && 'modelContext' in document) {
    pushUnique(document.modelContext);
  }
  return contexts;
}

function registerOnSingleContext(
  ctx: NavigatorModelContext,
  tools: WebMcpToolDescriptor[]
): string[] {
  if (registeredOnContext.has(ctx)) {
    return tools.map((t) => t.name);
  }

  const registeredNames: string[] = [];

  if (typeof ctx.registerTool === 'function') {
    for (const tool of tools) {
      try {
        ctx.unregisterTool?.(tool.name);
      } catch {
        // Ignore if tool was not yet registered
      }
      try {
        ctx.registerTool(tool);
        registeredNames.push(tool.name);
      } catch {
        // Ignore browser/sandbox registration collisions gracefully
      }
    }
  } else if (typeof ctx.provideContext === 'function') {
    try {
      ctx.provideContext({ tools });
      for (const tool of tools) {
        registeredNames.push(tool.name);
      }
    } catch {
      // Ignore browser/sandbox registration errors gracefully
    }
  }

  if (registeredNames.length > 0) {
    registeredOnContext.add(ctx);
  }

  return registeredNames;
}

export function registerAmaniWebMcpTools(
  modelContext?: NavigatorModelContext | null,
  getSnapshot?: () => WebMcpStudioSnapshot
): string[] {
  const contexts = collectModelContexts(modelContext);
  if (contexts.length === 0) {
    return [];
  }

  const tools = buildAmaniWebMcpTools(getSnapshot);
  const allNames = new Set<string>();

  for (const ctx of contexts) {
    for (const name of registerOnSingleContext(ctx, tools)) {
      allNames.add(name);
    }
  }

  return Array.from(allNames);
}

export function initWebMcpOnPageLoad(): string[] {
  if (typeof navigator === 'undefined' && typeof document === 'undefined') return [];

  if (!lifecycleListenersAttached) {
    lifecycleListenersAttached = true;
    const retryRegister = () => {
      registerAmaniWebMcpTools();
    };
    if (typeof document !== 'undefined' && document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', retryRegister, { once: true });
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('load', retryRegister, { once: true });
    }
  }

  return registerAmaniWebMcpTools();
}
