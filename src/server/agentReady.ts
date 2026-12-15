import { APP_ROUTES, getServiceDetailPath } from '../lib/routes';
import {
  STUDIO_FAQS,
  resolveSocialProfileUrls,
  resolveStudioAddress,
  resolveStudioEmail,
  resolveStudioPhone,
} from '../lib/studioIdentity';
import { formatCurrency, isConfiguredContactValue } from '../lib/validation';
import type { ProductItem, ServiceItem, SiteSettings } from '../types/cms';
import { normalizeOriginUrl } from './sitemap';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
export const SERVER_CARD_PATH = '/.well-known/mcp/server-card.json';
export const MCP_ENDPOINT_PATH = '/api/mcp';
export const LLMS_TXT_PATH = '/llms.txt';

export interface AgentContentInput {
  origin: string;
  settings: SiteSettings;
  services: ServiceItem[];
  products: ProductItem[];
}

export function buildAgentLinkHeader(rawOrigin: string): string {
  const origin = normalizeOriginUrl(rawOrigin);
  return [
    `<${origin}${LLMS_TXT_PATH}>; rel="alternate"; type="text/markdown"`,
    `<${origin}${SERVER_CARD_PATH}>; rel="service-desc"; type="application/json"`,
    `<${origin}/sitemap.xml>; rel="sitemap"; type="application/xml"`,
  ].join(', ');
}

function parseMediaRangeQ(acceptHeader: string, targetMime: string): number | null {
  const parts = acceptHeader.split(',');
  let bestQ: number | null = null;

  for (const rawPart of parts) {
    const segments = rawPart.trim().split(';');
    const mime = (segments[0] || '').trim().toLowerCase();
    if (mime !== targetMime) continue;

    let q = 1.0;
    for (const param of segments.slice(1)) {
      const [key, val] = param.trim().split('=');
      if (key?.toLowerCase() === 'q' && val !== undefined) {
        const parsed = Number.parseFloat(val);
        if (Number.isFinite(parsed)) {
          q = Math.max(0, Math.min(1, parsed));
        }
      }
    }

    if (bestQ === null || q > bestQ) {
      bestQ = q;
    }
  }

  return bestQ;
}

/**
 * Returns true when the HTTP client explicitly negotiates text/markdown
 * with equal or higher priority than text/html.
 */
export function prefersMarkdownResponse(acceptHeader?: string | string[] | null): boolean {
  const raw = Array.isArray(acceptHeader) ? acceptHeader.join(',') : acceptHeader || '';
  if (!raw.trim()) return false;

  const mdQ = parseMediaRangeQ(raw, 'text/markdown') ?? parseMediaRangeQ(raw, 'text/x-markdown');
  if (mdQ === null || mdQ <= 0) {
    return false;
  }

  const htmlQ = parseMediaRangeQ(raw, 'text/html');
  if (htmlQ === null) {
    return true;
  }

  return mdQ >= htmlQ;
}

export function isAssetOrApiPath(reqPath: string): boolean {
  const clean = (reqPath || '/').split('?')[0].toLowerCase();
  if (
    clean.startsWith('/api/') ||
    clean.startsWith('/uploads/') ||
    clean.startsWith('/.well-known/') ||
    clean === '/robots.txt' ||
    clean === '/sitemap.xml' ||
    clean === '/llms.txt'
  ) {
    return true;
  }
  return /\.[a-z0-9]{1,8}$/i.test(clean);
}

export function buildLlmsTxt({
  origin,
  settings,
  services,
  products,
}: AgentContentInput): string {
  const normalizedOrigin = normalizeOriginUrl(origin);
  const company = (settings.companyName || 'Amani Studio').trim();
  const tagline = (settings.tagline || 'Creative Media, Sound & Event Production').trim();
  const studioEmail = resolveStudioEmail(settings);
  const studioPhone = resolveStudioPhone(settings);
  const studioAddress = resolveStudioAddress(settings);
  const address = studioAddress.formatted;
  const serviceArea = isConfiguredContactValue(settings.serviceArea)
    ? settings.serviceArea.trim()
    : '';
  const socialUrls = resolveSocialProfileUrls(settings.socialLinks);

  const publishedServices = (services || [])
    .filter((s) => s.published !== false)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const publishedProducts = (products || [])
    .filter((p) => p.published !== false)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  const lines: string[] = [
    `# ${company}`,
    '',
    `> ${tagline}. ${settings.aboutDescription || settings.seoDescription || ''}`.trim(),
    '',
    '## Key Pages',
    '',
    `- [Home](${normalizedOrigin}/): Production overview, hero disciplines, equipment catalog, booking form, and team.`,
    `- [About Us](${normalizedOrigin}${APP_ROUTES.ABOUT}): Company mission, end-to-end production workflow, and leadership team.`,
    `- [Contact Us](${normalizedOrigin}${APP_ROUTES.CONTACT}): Direct contact desk, email (${studioEmail}), inquiry form, and studio scheduling.`,
    `- [Privacy Policy](${normalizedOrigin}${APP_ROUTES.PRIVACY}): Data protection and booking inquiry privacy standards.`,
    `- [Terms and Conditions](${normalizedOrigin}${APP_ROUTES.TERMS}): Booking review process, production agreements, and offer conditions.`,
    '',
    '## Production Services',
    '',
  ];

  for (const svc of publishedServices) {
    const url = `${normalizedOrigin}${getServiceDetailPath(svc.slug)}`;
    const rate =
      svc.startingPrice > 0
        ? ` (Starting from ${formatCurrency(svc.startingPrice, settings.currencyCode, settings.currencySymbol)})`
        : '';
    lines.push(`- [${svc.title}](${url})${rate}: ${svc.shortSummary}`);
  }

  if (publishedProducts.length > 0) {
    lines.push('', '## Studio Equipment Shop', '');
    for (const prod of publishedProducts) {
      const priceStr = formatCurrency(prod.price, settings.currencyCode, settings.currencySymbol);
      const stock = prod.inStock && prod.stockQuantity !== 0 ? 'In Stock' : 'Out of Stock';
      lines.push(`- **${prod.name}** (${prod.category} · ${priceStr} · ${stock}): ${prod.shortDescription}`);
    }
  }

  lines.push(
    '',
    '## Contact & Scheduling',
    '',
    `- Email: mailto:${studioEmail}`,
    ...(studioPhone ? [`- Phone: tel:${studioPhone.replace(/[^+\d]/g, '')} (${studioPhone})`] : []),
    ...(address ? [`- Studio Address: ${address}`] : []),
    ...(serviceArea ? [`- Service Area: ${serviceArea}`] : []),
    `- Booking Request Form: ${normalizedOrigin}/#booking`,
    ...(socialUrls.length > 0 ? [`- Official Profiles: ${socialUrls.join(', ')}`] : []),
    '',
    '## Agent & Machine-Readable Interfaces',
    '',
    `- [MCP Server Card (SEP-1649)](${normalizedOrigin}${SERVER_CARD_PATH})`,
    `- [MCP Streamable HTTP Endpoint](${normalizedOrigin}${MCP_ENDPOINT_PATH})`,
    `- [XML Sitemap](${normalizedOrigin}/sitemap.xml)`,
    `- Markdown Negotiation: Send \`Accept: text/markdown\` to public pages (\`/\`, \`/about\`, \`/contact\`, \`/services/:slug\`, \`/privacy\`, \`/terms\`).`,
    ''
  );

  return lines.join('\n');
}

export function buildMarkdownForRoute({
  reqPath,
  origin,
  settings,
  services,
  products,
}: AgentContentInput & { reqPath: string }): { markdown: string; statusCode: number; noindex?: boolean } {
  const normalizedOrigin = normalizeOriginUrl(origin);
  const cleanPath = (reqPath || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const company = (settings.companyName || 'Amani Studio').trim();
  const studioEmail = resolveStudioEmail(settings);
  const studioPhone = resolveStudioPhone(settings);
  const studioAddress = resolveStudioAddress(settings);
  const address = studioAddress.formatted;
  const serviceArea = isConfiguredContactValue(settings.serviceArea)
    ? settings.serviceArea.trim()
    : '';
  const socialUrls = resolveSocialProfileUrls(settings.socialLinks);

  const publishedServices = (services || [])
    .filter((s) => s.published !== false)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const publishedProducts = (products || [])
    .filter((p) => p.published !== false)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  const footerLinksBlock = [
    '---',
    '',
    '## Contact & Pages',
    '',
    `- Email: [${studioEmail}](mailto:${studioEmail})`,
    ...(studioPhone ? [`- Phone: [${studioPhone}](tel:${studioPhone.replace(/[^+\d]/g, '')})`] : []),
    ...(address ? [`- Location: ${address}`] : []),
    ...(serviceArea ? [`- Service Area: ${serviceArea}`] : []),
    `- [Home](${normalizedOrigin}/)`,
    `- [About Us](${normalizedOrigin}${APP_ROUTES.ABOUT})`,
    `- [Contact Us](${normalizedOrigin}${APP_ROUTES.CONTACT})`,
    `- [Privacy Policy](${normalizedOrigin}${APP_ROUTES.PRIVACY})`,
    `- [Terms and Conditions](${normalizedOrigin}${APP_ROUTES.TERMS})`,
    `- [llms.txt](${normalizedOrigin}${LLMS_TXT_PATH}) · [MCP Server Card](${normalizedOrigin}${SERVER_CARD_PATH})`,
    '',
  ];

  if (cleanPath === '/' || cleanPath === '') {
    const md: string[] = [
      `# ${company} — ${settings.tagline || 'Creative Media, Sound & Event Production'}`,
      '',
      settings.aboutDescription || settings.seoDescription || '',
      '',
      settings.aboutServicesSummary || '',
      '',
      '## Production Services',
      '',
      ...publishedServices.map((svc) => {
        const rate =
          svc.startingPrice > 0
            ? ` — Starting from ${formatCurrency(svc.startingPrice, settings.currencyCode, settings.currencySymbol)}`
            : '';
        return `- [${svc.title}](${normalizedOrigin}${getServiceDetailPath(svc.slug)})${rate}\n  ${svc.shortSummary}`;
      }),
      '',
      '## Equipment Catalog',
      '',
      ...publishedProducts.map((prod) => {
        const priceStr = formatCurrency(prod.price, settings.currencyCode, settings.currencySymbol);
        return `- **${prod.name}** (${prod.category} · ${priceStr}): ${prod.shortDescription}`;
      }),
      '',
      '## Frequently Asked Questions',
      '',
      ...STUDIO_FAQS.flatMap((faq) => [`### ${faq.question}`, '', faq.answer, '']),
      ...(socialUrls.length > 0 ? ['## External Profiles', '', ...socialUrls.map((u) => `- ${u}`), ''] : []),
      ...footerLinksBlock,
    ];
    return { markdown: md.filter((line) => line !== undefined).join('\n'), statusCode: 200 };
  }

  if (cleanPath === APP_ROUTES.ABOUT) {
    const md: string[] = [
      `# About ${company}`,
      '',
      settings.aboutHeading ? `## ${settings.aboutHeading}` : '',
      '',
      settings.aboutDescription || '',
      '',
      settings.aboutServicesSummary || '',
      '',
      '## Core Capabilities',
      '',
      ...publishedServices.map(
        (svc) => `- [${svc.title}](${normalizedOrigin}${getServiceDetailPath(svc.slug)}): ${svc.shortSummary}`
      ),
      '',
      ...footerLinksBlock,
    ];
    return { markdown: md.join('\n'), statusCode: 200 };
  }

  if (cleanPath === APP_ROUTES.CONTACT) {
    const md: string[] = [
      `# Contact ${company}`,
      '',
      `Reach our production coordination desk directly or submit a booking request for photography, videography, livestreaming, conference sound systems, or podcast studio sessions.`,
      '',
      '## Direct Channels',
      '',
      `- Email: [${studioEmail}](mailto:${studioEmail})`,
      ...(studioPhone ? [`- Phone: [${studioPhone}](tel:${studioPhone.replace(/[^+\d]/g, '')})`] : []),
      ...(address ? [`- Studio Address: ${address}`] : []),
      ...(serviceArea ? [`- Service Area: ${serviceArea}`] : []),
      `- Online Booking Request: ${normalizedOrigin}/#booking`,
      '',
      ...footerLinksBlock,
    ];
    return { markdown: md.join('\n'), statusCode: 200 };
  }

  if (cleanPath === APP_ROUTES.PRIVACY) {
    const md: string[] = [
      `# Privacy Policy — ${company}`,
      '',
      settings.privacyPolicyContent || '',
      '',
      ...footerLinksBlock,
    ];
    return { markdown: md.join('\n'), statusCode: 200 };
  }

  if (cleanPath === APP_ROUTES.TERMS) {
    const md: string[] = [
      `# Terms and Conditions — ${company}`,
      '',
      settings.termsContent || '',
      '',
      ...footerLinksBlock,
    ];
    return { markdown: md.join('\n'), statusCode: 200 };
  }

  if (cleanPath.startsWith('/services/')) {
    const slug = decodeURIComponent(cleanPath.slice('/services/'.length));
    const matched = publishedServices.find((s) => s.slug === slug);
    if (!matched) {
      return {
        statusCode: 404,
        noindex: true,
        markdown: `# 404 — Service Not Found\n\nNo published service matches \`${slug}\`.\n\n${footerLinksBlock.join('\n')}`,
      };
    }

    const rate =
      matched.startingPrice > 0
        ? `**Starting Investment:** ${formatCurrency(matched.startingPrice, settings.currencyCode, settings.currencySymbol)}`
        : '';

    const md: string[] = [
      `# ${matched.title} — ${company}`,
      '',
      matched.shortSummary,
      '',
      rate,
      '',
      matched.fullDescription || '',
      '',
      ...(matched.deliverables?.length
        ? ['## Deliverables & Scope', '', ...matched.deliverables.map((d) => `- ${d}`), '']
        : []),
      ...footerLinksBlock,
    ];
    return { markdown: md.join('\n'), statusCode: 200 };
  }

  if (cleanPath === APP_ROUTES.ADMIN || cleanPath.startsWith('/admin/')) {
    return {
      statusCode: 200,
      noindex: true,
      markdown: `# ${company} — Admin Dashboard\n\nProtected administrator workspace (noindex).\n`,
    };
  }

  return {
    statusCode: 404,
    noindex: true,
    markdown: `# 404 — Page Not Found\n\nThe requested path \`${cleanPath}\` does not exist on ${company}.\n\n${footerLinksBlock.join('\n')}`,
  };
}

export const MCP_TOOLS_DEFINITIONS = [
  {
    name: 'get_studio_info',
    description:
      'Retrieve official business profile, contact email, service area, social links, and key page URLs for Amani Studio.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_studio_services',
    description:
      'List all published creative production services offered by Amani Studio with deliverables, starting prices, and service URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Optional keyword filter (e.g., photography, livestreaming, podcast, sound).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_equipment_products',
    description:
      'List production cameras, microphones, tripods, and lenses available in the Amani Studio Equipment Shop.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Optional equipment category filter.',
        },
      },
      additionalProperties: false,
    },
  },
] as const;

/**
 * Publishes an SEP-1649 compliant MCP Server Card at /.well-known/mcp/server-card.json
 */
export function buildMcpServerCard({
  origin,
  settings,
  services,
}: Pick<AgentContentInput, 'origin' | 'settings' | 'services'>) {
  const normalizedOrigin = normalizeOriginUrl(origin);
  const company = (settings.companyName || 'Amani Studio').trim();
  const endpointUrl = `${normalizedOrigin}${MCP_ENDPOINT_PATH}`;
  const publishedCount = (services || []).filter((s) => s.published !== false).length;

  return {
    $schema: 'https://modelcontextprotocol.io/schemas/server-card/v1.json',
    name: 'amani-studio',
    title: company,
    version: '1.0.0',
    description:
      settings.seoDescription ||
      settings.aboutDescription ||
      `${company} creative media production, photography, videography, livestreaming, sound engineering, and podcast studio.`,
    protocolVersion: MCP_PROTOCOL_VERSION,
    serverInfo: {
      name: 'amani-studio',
      title: company,
      version: '1.0.0',
    },
    endpoint: endpointUrl,
    transport: {
      type: 'streamable-http',
      url: endpointUrl,
    },
    capabilities: {
      tools: { listChanged: false },
      resources: { listChanged: false },
    },
    tools: MCP_TOOLS_DEFINITIONS,
    resources: [
      {
        uri: `${normalizedOrigin}${LLMS_TXT_PATH}`,
        name: 'llms.txt',
        description: `Complete AI summary of ${company} pages, ${publishedCount} production services, equipment catalog, and contact details.`,
        mimeType: 'text/markdown',
      },
    ],
    documentationUrl: `${normalizedOrigin}${LLMS_TXT_PATH}`,
    homepage: `${normalizedOrigin}/`,
    contactEmail: resolveStudioEmail(settings),
  };
}

export interface JsonRpcRequestPayload {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export function handleMcpJsonRpc({
  body,
  origin,
  settings,
  services,
  products,
}: AgentContentInput & { body: JsonRpcRequestPayload }) {
  const normalizedOrigin = normalizeOriginUrl(origin);
  const id = body?.id ?? null;
  const method = typeof body?.method === 'string' ? body.method : '';
  const params = (body?.params && typeof body.params === 'object' ? body.params : {}) as Record<
    string,
    unknown
  >;

  const company = (settings.companyName || 'Amani Studio').trim();
  const studioEmail = resolveStudioEmail(settings);
  const studioPhone = resolveStudioPhone(settings);
  const publishedServices = (services || [])
    .filter((s) => s.published !== false)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const publishedProducts = (products || [])
    .filter((p) => p.published !== false)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  if (method === 'initialize') {
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false },
          },
          serverInfo: {
            name: 'amani-studio',
            title: company,
            version: '1.0.0',
          },
        },
      },
    };
  }

  if (method === 'notifications/initialized' || method === 'ping') {
    return {
      status: 200,
      payload: { jsonrpc: '2.0', id, result: {} },
    };
  }

  if (method === 'tools/list') {
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOLS_DEFINITIONS,
        },
      },
    };
  }

  if (method === 'tools/call') {
    const toolName = typeof params.name === 'string' ? params.name : '';
    const args = (params.arguments && typeof params.arguments === 'object'
      ? params.arguments
      : {}) as Record<string, unknown>;

    if (toolName === 'get_studio_info') {
      const studioAddress = resolveStudioAddress(settings);
      const info = {
        name: company,
        tagline: settings.tagline,
        description: settings.aboutDescription,
        email: studioEmail,
        ...(studioPhone ? { phone: studioPhone } : {}),
        address: studioAddress.formatted,
        addressDetails: {
          ...(studioAddress.streetAddress ? { streetAddress: studioAddress.streetAddress } : {}),
          addressLocality: studioAddress.addressLocality,
          addressCountry: studioAddress.addressCountry,
        },
        ...(isConfiguredContactValue(settings.serviceArea)
          ? { serviceArea: settings.serviceArea }
          : {}),
        currency: settings.currencyCode || 'RWF',
        pages: {
          home: `${normalizedOrigin}/`,
          about: `${normalizedOrigin}${APP_ROUTES.ABOUT}`,
          contact: `${normalizedOrigin}${APP_ROUTES.CONTACT}`,
          privacy: `${normalizedOrigin}${APP_ROUTES.PRIVACY}`,
          terms: `${normalizedOrigin}${APP_ROUTES.TERMS}`,
          llmsTxt: `${normalizedOrigin}${LLMS_TXT_PATH}`,
        },
        sameAs: resolveSocialProfileUrls(settings.socialLinks),
      };
      return {
        status: 200,
        payload: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(info, null, 2) }],
            structuredContent: info,
          },
        },
      };
    }

    if (toolName === 'list_studio_services') {
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
      const filtered = q
        ? publishedServices.filter(
            (s) =>
              s.title.toLowerCase().includes(q) ||
              s.shortSummary.toLowerCase().includes(q) ||
              s.slug.toLowerCase().includes(q)
          )
        : publishedServices;
      const items = filtered.map((s) => ({
        slug: s.slug,
        title: s.title,
        summary: s.shortSummary,
        startingPrice: s.startingPrice,
        currency: settings.currencyCode || 'RWF',
        deliverables: s.deliverables,
        url: `${normalizedOrigin}${getServiceDetailPath(s.slug)}`,
      }));
      return {
        status: 200,
        payload: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify({ services: items }, null, 2) }],
            structuredContent: { services: items },
          },
        },
      };
    }

    if (toolName === 'list_equipment_products') {
      const cat = typeof args.category === 'string' ? args.category.trim().toLowerCase() : '';
      const filtered = cat
        ? publishedProducts.filter((p) => p.category.toLowerCase().includes(cat))
        : publishedProducts;
      const items = filtered.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        shortDescription: p.shortDescription,
        price: p.price,
        currency: settings.currencyCode || 'RWF',
        inStock: p.inStock && p.stockQuantity !== 0,
        specs: p.specs,
      }));
      return {
        status: 200,
        payload: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify({ products: items }, null, 2) }],
            structuredContent: { products: items },
          },
        },
      };
    }

    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName || '(empty)'}` },
      },
    };
  }

  if (method === 'resources/list') {
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: `${normalizedOrigin}${LLMS_TXT_PATH}`,
              name: 'llms.txt',
              description: `${company} machine-readable summary`,
              mimeType: 'text/markdown',
            },
          ],
        },
      },
    };
  }

  if (method === 'resources/read') {
    const text = buildLlmsTxt({ origin: normalizedOrigin, settings, services, products });
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri: `${normalizedOrigin}${LLMS_TXT_PATH}`,
              mimeType: 'text/markdown',
              text,
            },
          ],
        },
      },
    };
  }

  return {
    status: 200,
    payload: {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Unsupported MCP method: ${method || '(empty)'}` },
    },
  };
}
