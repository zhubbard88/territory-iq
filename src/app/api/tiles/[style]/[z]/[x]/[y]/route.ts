import { NextRequest, NextResponse } from 'next/server';

const ESRI_SERVICES: Record<string, string> = {
  voyager: 'World_Street_Map',
  positron: 'Canvas/World_Light_Gray_Base',
  positron_labels: 'Canvas/World_Light_Gray_Reference',
  dark: 'Canvas/World_Dark_Gray_Base',
  dark_labels: 'Canvas/World_Dark_Gray_Reference',
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ style: string; z: string; x: string; y: string }> }
) {
  const { style, z, x, y } = await context.params;
  const service = ESRI_SERVICES[style];
  if (!service || !/^\d{1,2}$/.test(z) || !/^\d{1,6}$/.test(x) || !/^\d{1,6}$/.test(y)) {
    return new NextResponse('Invalid tile coordinates', { status: 400 });
  }

  // Note: Esri ArcGIS tile endpoint uses /{z}/{y}/{x} order
  const upstream = `https://server.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/${z}/${y}/${x}`;

  try {
    const res = await fetch(upstream, {
      headers: { 'User-Agent': 'TerritoryIQ/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return new NextResponse('Tile unavailable', { status: res.status });
    }
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const buf = await res.arrayBuffer();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      },
    });
  } catch {
    return new NextResponse('Tile fetch failed', { status: 502 });
  }
}
