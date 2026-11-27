import type { Metadata } from 'next';
import './globals.css';
import './experience.css';
import './medical-accents.css';
import './brand.css';

export const metadata: Metadata = {
  title: 'وصال | مساحة أهدأ لعيادتك',
  description: 'وصال لإدارة العيادات. المرضى والمواعيد والسجلات الطبية في مساحة عربية واحدة، لتتفرغ لما يهم: رعاية مرضاك.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Companion/browser extensions inject attributes on <html> before hydration.
  // Limit this exception to the root element; descendants keep their checks.
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
