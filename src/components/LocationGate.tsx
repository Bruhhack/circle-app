'use client';

import { useState } from 'react';
import { MapPin, Navigation } from 'lucide-react';
import { reverseGeocodeName } from '@/lib/geo';

interface LocationGateProps {
  onLocationSaved: (lat: number, lng: number, locationName: string) => Promise<void>;
}

export default function LocationGate({ onLocationSaved }: LocationGateProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleRequestLocation() {
    setError(null);
    setLoading(true);

    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser. Use the demo neighborhood below.');
      setLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const name = await reverseGeocodeName(lat, lng);
          await onLocationSaved(lat, lng, name);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to save location');
          setLoading(false);
        }
      },
      (geoErr) => {
        setError(
          geoErr.message ||
            'Location permission was denied. Allow location in your browser or use the demo neighborhood below.'
        );
        setLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleDemoLocation() {
    setError(null);
    setLoading(true);
    try {
      await onLocationSaved(19.076, 72.8777, 'Bandra West');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save demo location');
      setLoading(false);
    }
  }

  return (
    <div className="center-screen">
      <div className="auth-card" style={{ textAlign: 'center' }}>
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            background: 'var(--red-soft)',
            border: '2px solid var(--red)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 18,
          }}
        >
          <MapPin size={28} color="var(--red)" />
        </div>

        <h1 style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>
          Enable Location Access
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: 14, marginTop: 10, lineHeight: 1.6 }}>
          Circle is a local media platform. Share your location to discover the nearest people to add as friends, view their 24h stories, and see local photo reels & communities.
        </p>

        {error && (
          <div
            style={{
              marginTop: 16,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--red-soft)',
              border: '1px solid var(--red-border)',
              color: '#b91c1c',
              fontSize: 13,
              fontWeight: 600,
              textAlign: 'left',
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 22 }}>
          <button
            id="allow-location-btn"
            type="button"
            className="btn-red"
            onClick={handleRequestLocation}
            disabled={loading}
            style={{ width: '100%' }}
          >
            <Navigation size={16} />
            {loading ? 'Locating...' : 'Allow Location Access'}
          </button>

          <button
            id="demo-location-btn"
            type="button"
            className="btn-outline"
            onClick={handleDemoLocation}
            disabled={loading}
            style={{ width: '100%' }}
          >
            Use Demo Neighborhood (Bandra West)
          </button>
        </div>
      </div>
    </div>
  );
}
