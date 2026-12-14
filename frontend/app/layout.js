import './globals.css';

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || 'Live Classes';

export const metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: 'Join live classes without leaving the website.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0B3BC4',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
