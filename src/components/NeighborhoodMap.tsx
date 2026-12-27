'use client';

import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';
import { Community, Profile, Story } from '@/lib/types';
import { formatDistance, haversineKm } from '@/lib/geo';

interface NeighborhoodMapProps {
  currentUser: Profile;
  profiles: Profile[];
  communities: Community[];
  stories: Story[];
  friendIds: Set<string>;
  radiusKm: number | null;
  onAddFriend: (id: string) => Promise<void>;
  onOpenDM: (id: string) => void;
}

export default function NeighborhoodMap({
  currentUser,
  profiles,
  communities,
  stories,
  friendIds,
  radiusKm,
}: NeighborhoodMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<import('leaflet').Map | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current || currentUser.lat === null || currentUser.lng === null) {
      return;
    }

    let cancelled = false;

    async function initMap() {
      const L = await import('leaflet');
      if (cancelled || !mapContainerRef.current) return;

      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }

      const centerLat = currentUser.lat!;
      const centerLng = currentUser.lng!;

      const map = L.map(mapContainerRef.current, {
        center: [centerLat, centerLng],
        zoom: 14,
        zoomControl: true,
      });
      mapInstanceRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      // Approximate radius circle around user
      const displayRadiusMeters = (radiusKm ?? 5) * 1000;
      L.circle([centerLat, centerLng], {
        radius: displayRadiusMeters,
        color: '#e5192d',
        weight: 2,
        opacity: 0.6,
        fillColor: '#e5192d',
        fillOpacity: 0.06,
      }).addTo(map);

      // Current user marker
      const meIcon = L.divIcon({
        className: 'circle-map-pin',
        html: `<div style="width:18px;height:18px;border-radius:50%;background:#e5192d;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.4);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      L.marker([centerLat, centerLng], { icon: meIcon })
        .addTo(map)
        .bindPopup(`<strong>You (${currentUser.location_name || 'Here'})</strong>`);

      const activeStoryAuthors = new Set(stories.map((s) => s.author_id));

      // Nearby people markers
      profiles
        .filter((p) => p.id !== currentUser.id && p.lat !== null && p.lng !== null)
        .forEach((p) => {
          const dist = haversineKm(centerLat, centerLng, p.lat, p.lng);
          if (radiusKm !== null && dist !== null && dist > radiusKm) return;

          const hasStory = activeStoryAuthors.has(p.id);
          const isFriend = friendIds.has(p.id);
          const avatarUrl =
            p.avatar_url ||
            `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(p.display_name)}`;

          const personIcon = L.divIcon({
            className: 'circle-map-avatar',
            html: `<div style="width:36px;height:36px;border-radius:50%;overflow:hidden;border:3px solid ${
              hasStory ? '#e5192d' : isFriend ? '#0a0a0a' : '#ffffff'
            };box-shadow:0 2px 8px rgba(0,0,0,0.28);background:#fff;"><img src="${avatarUrl}" style="width:100%;height:100%;object-fit:cover;" /></div>`,
            iconSize: [36, 36],
            iconAnchor: [18, 18],
          });

          L.marker([p.lat!, p.lng!], { icon: personIcon })
            .addTo(map)
            .bindPopup(
              `<div style="font-family:sans-serif;min-width:140px;">
                <strong>${p.display_name}</strong><br/>
                <span style="color:#525252;font-size:12px;">@${p.username} · ${formatDistance(dist)}</span><br/>
                ${hasStory ? '<span style="color:#e5192d;font-weight:700;font-size:11px;">● Active 24h Story</span>' : ''}
              </div>`
            );
        });

      // Local community markers
      communities
        .filter((c) => c.lat !== null && c.lng !== null)
        .forEach((c) => {
          const dist = haversineKm(centerLat, centerLng, c.lat, c.lng);
          if (radiusKm !== null && dist !== null && dist > radiusKm) return;

          const commIcon = L.divIcon({
            className: 'circle-map-comm',
            html: `<div style="padding:4px 8px;border-radius:999px;background:#0a0a0a;color:#fff;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.25);border:2px solid #fff;">★ ${c.name}</div>`,
            iconSize: [120, 26],
            iconAnchor: [60, 13],
          });

          L.marker([c.lat!, c.lng!], { icon: commIcon })
            .addTo(map)
            .bindPopup(
              `<div style="font-family:sans-serif;">
                <strong>${c.name}</strong><br/>
                <span style="color:#525252;font-size:12px;">${c.category} · ${c.member_count || 0} members</span>
              </div>`
            );
        });
    }

    initMap();

    return () => {
      cancelled = true;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [currentUser, profiles, communities, stories, friendIds, radiusKm]);

  return (
    <div style={{ marginTop: 14 }}>
      <div
        ref={mapContainerRef}
        style={{
          width: '100%',
          height: 460,
          borderRadius: 16,
          border: '1px solid var(--border)',
          overflow: 'hidden',
          zIndex: 1,
        }}
      />
      <div
        style={{
          display: 'flex',
          gap: 16,
          flexWrap: 'wrap',
          marginTop: 10,
          fontSize: 12,
          color: 'var(--text-muted)',
        }}
      >
        <span>🔴 Red ring = Active 24h Story</span>
        <span>⚫ Black ring = Friend</span>
        <span>★ Black pill = Local Community</span>
        <span>Approximate radius circle shown for privacy</span>
      </div>
    </div>
  );
}
