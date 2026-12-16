# NashDate search visibility

## Public search pages

The public landing page is the primary indexable page. It uses a canonical URL, a concise search title and description, Open Graph and X/Twitter metadata, and structured data for the NashDate organization, website, web application and visible FAQ content. The 1200 × 630 social preview is `/assets/social-share.png`.

The privacy policy and terms pages have their own descriptions and canonical URLs. The account app, onboarding form and admin dashboard are excluded from indexing with page metadata and Cloudflare `X-Robots-Tag` headers. They remain crawlable so search engines can read the no-index directives; they are not listed in the sitemap.

`/robots.txt` allows public crawling and points to `/sitemap.xml`. The sitemap lists only the landing page and public legal pages.

## After connecting a custom domain

The current canonical host is `https://nashdate.pages.dev`. Once a production custom domain is selected and live, replace that host consistently in `index.html`, `privacy.html`, `terms.html`, `robots.txt`, and `sitemap.xml`; then submit the custom-domain sitemap to Google Search Console and Bing Webmaster Tools. Verify domain ownership using the provider's DNS instructions. Do not keep both the Pages URL and custom domain as canonical hosts.

Search position cannot be guaranteed by metadata. It will depend on indexing, a stable production domain, useful content, real member activity, links and the quality of the service over time. NashDate does not publish fabricated user counts, ratings, testimonials, independent verification claims or office addresses.
