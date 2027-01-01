import type { Metadata } from 'next';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'TerritoryIQ — Visual MedTech Territory & Quota Planner',
  description:
    'Explore a curated MedTech product repository, pull live CMS 2024 physician and hospital volumes for any US territory, visualize accounts on an interactive vector map, and model quota impact in real time.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
