'use client';

import { Profile } from '@/lib/types';
import { formatDistance, haversineKm } from '@/lib/geo';
import { MapPin, UserPlus, Check, MessageSquare } from 'lucide-react';

interface NearbyPeopleProps {
  currentUser: Profile;
  profiles: Profile[];
  friendIds: Set<string>;
  onAddFriend: (targetUserId: string) => Promise<void>;
  onRemoveFriend: (targetUserId: string) => Promise<void>;
  onOpenDM: (targetUserId: string) => void;
}

export default function NearbyPeople({
  currentUser,
  profiles,
  friendIds,
  onAddFriend,
  onRemoveFriend,
  onOpenDM,
}: NearbyPeopleProps) {
  const others = profiles
    .filter((p) => p.id !== currentUser.id)
    .map((p) => ({
      ...p,
      distanceKm: haversineKm(currentUser.lat, currentUser.lng, p.lat, p.lng),
    }))
    .sort((a, b) => {
      if (a.distanceKm === null && b.distanceKm === null) return 0;
      if (a.distanceKm === null) return 1;
      if (b.distanceKm === null) return -1;
      return a.distanceKm - b.distanceKm;
    });

  const recommended = others.filter((p) => !friendIds.has(p.id));
  const friends = others.filter((p) => friendIds.has(p.id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <section>
        <h1 className="section-title">Recommended Nearest People</h1>
        <p className="section-sub">
          Sorted by distance from {currentUser.location_name || 'your location'} — add friends to see their 24h stories
        </p>

        {recommended.length === 0 ? (
          <div className="card" style={{ marginTop: 14 }}>
            <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
              You&apos;ve added everyone nearby so far! Invite neighbors to join Circle.
            </p>
          </div>
        ) : (
          <div className="cards-grid">
            {recommended.map((person) => (
              <div key={person.id} className="card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <img
                    className="avatar avatar-lg"
                    src={
                      person.avatar_url ||
                      `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(person.display_name)}`
                    }
                    alt={person.display_name}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{person.display_name}</div>
                    <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>@{person.username}</div>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--red)',
                        marginTop: 4,
                      }}
                    >
                      <MapPin size={12} />
                      <span>{formatDistance(person.distanceKm)}</span>
                      {person.location_name ? ` · ${person.location_name}` : ''}
                    </div>
                  </div>
                </div>

                {person.bio && (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    {person.bio}
                  </p>
                )}

                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn-red btn-red-sm"
                    style={{ flex: 1 }}
                    onClick={() => onAddFriend(person.id)}
                  >
                    <UserPlus size={14} />
                    Add Friend
                  </button>
                  <button
                    type="button"
                    className="btn-outline btn-outline-sm"
                    onClick={() => onOpenDM(person.id)}
                    aria-label={`Message ${person.display_name}`}
                  >
                    <MessageSquare size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="section-title">Your Friends ({friends.length})</h2>
        <p className="section-sub">
          Friends&apos; 24-hour disappearing stories appear in your feed
        </p>

        {friends.length === 0 ? (
          <div className="card" style={{ marginTop: 14 }}>
            <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
              No friends added yet. Add someone from Recommended Nearest People above!
            </p>
          </div>
        ) : (
          <div className="cards-grid">
            {friends.map((friend) => (
              <div key={friend.id} className="card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <img
                    className="avatar avatar-lg"
                    src={
                      friend.avatar_url ||
                      `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(friend.display_name)}`
                    }
                    alt={friend.display_name}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{friend.display_name}</div>
                    <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>@{friend.username}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-light)', marginTop: 3 }}>
                      {formatDistance(friend.distanceKm)}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn-red btn-red-sm"
                    style={{ flex: 1 }}
                    onClick={() => onOpenDM(friend.id)}
                  >
                    <MessageSquare size={14} />
                    Message
                  </button>
                  <button
                    type="button"
                    className="btn-outline btn-outline-sm"
                    onClick={() => onRemoveFriend(friend.id)}
                  >
                    <Check size={14} />
                    Friends
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
