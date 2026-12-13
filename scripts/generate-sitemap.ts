import 'dotenv/config';
import { getPublicCmsForSeo } from '../src/server/seo';
import { writeStaticSitemapFile } from '../src/server/sitemap';

async function main() {
  const configuredOrigin =
    process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
      ? process.env.APP_URL
      : process.env.SITE_URL || 'https://amanistudios.live';

  const { settings, services } = await getPublicCmsForSeo();
  const result = await writeStaticSitemapFile({
    outputPath: process.argv[2] || 'public/sitemap.xml',
    origin: configuredOrigin,
    services,
    settings,
  });

  console.log(`Generated sitemap at ${result.outputPath} (${result.urlCount} URLs).`);
}

main().catch((err) => {
  console.error('Failed to generate sitemap.xml:', err);
  process.exit(1);
});
