import type { Metadata } from 'next';
import './globals.css';
import Sidebar from '@/components/Sidebar';

export const metadata: Metadata = {
  title: 'DNS-Knock Dashboard',
  description: 'DNS-resolver-native authentication control panel — manage device keys, sites, blocklist, and logs.',
  keywords: ['dns-knock', 'authentication', 'dns', 'access-control', 'cloudflare'],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var orgFetch = window.fetch;
                window.fetch = function(url, init) {
                  if (typeof url === 'string' && url.startsWith('/api/')) {
                    url = 'https://dns-knock-resolver.dheelepn.workers.dev' + url;
                  }
                  return orgFetch(url, init);
                };
              })();
            `,
          }}
        />
      </head>
      <body>
        <Sidebar />
        <div className="main-content">
          <div className="content-area fade-in">
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
