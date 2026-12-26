import './globals.css';

const fontVars = {
  '--font-display': "'Playfair Display', 'Georgia', 'Times New Roman', serif",
  '--font-body': "'Manrope', 'Segoe UI', system-ui, sans-serif",
  '--font-mono': "'JetBrains Mono', 'Consolas', ui-monospace, monospace",
};

export const metadata = {
  title: '✈ Наш маршрут — birthday express',
  description: 'Подарок, который собирается по буквам: 5 глав, 5 слов, одно путешествие.',
  icons: {
    icon: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 64 64%22%3E%3Crect width=%2264%22 height=%2264%22 rx=%2214%22 fill=%22%23fdf5f1%22/%3E%3Ctext x=%2232%22 y=%2246%22 font-size=%2236%22 text-anchor=%22middle%22 fill=%22%23c2496a%22%3E%E2%9C%88%3C/text%3E%3C/svg%3E',
  },
};

export const viewport = { themeColor: '#fdf5f1' };

export default function RootLayout({ children }) {
  return (
    <html lang="ru" style={fontVars}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;0,700;0,800;1,600;1,700;1,800&family=Manrope:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}