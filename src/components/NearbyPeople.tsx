'use client';

import { useState } from 'react';
import { Community, Friendship, Profile, Story } from '@/lib/types';
import { formatDistance, haversineKm } from '@/lib/geo';
import NeighborhoodMap from './NeighborhoodMap';
import {
  MapPin,
  UserPlus,
  Check,
  MessageSquare,
  Map as MapIcon,
  List,
  Users,
  Clock,
  X,
} from 'lucide-react';

interface NearbyPeopleProps {
  currentUser: Profile;
  profiles: Profile[];
  friendships: Friendship[];
  friendIds: Set<string>;
  communities: Community[];
  communityMembers: { community_id: string; user_id: string }[];
  stories: Story[];
  radiusKm: number | null;
  onChangeRadius: (km: number | null) => void;
  onAddFriend: (targetUserId: string) => Promise<void>;
  onAcceptFriend: (friendshipId: string) => Promise<void>;
  onDeclineFriend: (friendshipId: string) => Promise<void>;
  onRemoveFriend: (targetUserId: string) => Promise<void>;
  onOpenDM: (targetUserId: string) => void;
}

const RADIUS_OPTIONS: { label: string; value: number | null }[] = [
  { label: '1 km', value: 1 },
  { label: '5 km', value: 5 },
  { label: '15 km', value: 15 },
  { label: 'All Nearby', value: null },
];

export default function NearbyPeople({
  currentUser,
  profiles,
  friendships,
  friendIds,
  communities,
  communityMembers,
  stories,
  radiusKm,
  onChangeRadius,
  onAddFriend,
  onAcceptFriend,
  onDeclineFriend,
  onRemoveFriend,
  onOpenDM,
}: NearbyPeopleProps) {
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  const profileMap = new Map(profiles.map((p) => [p.id, p]));

  // Incoming & outgoing pending requests
  const incomingRequests = friendships.filter(
    (f) => f.addressee_id === currentUser.id && f.status === 'pending'
  );
  const outgoingPendingIds = new Set(
    friendships
      .filter((f) => f.requester_id === currentUser.id && f.status === 'pending')
      .map((f) => f.addressee_id)
  );

  // My joined communities for shared-community calculation
  const myCommunityIds = new Set(
    communityMembers.filter((m) => m.user_id === currentUser.id).map((m) => m.community_id)
  );

  function getMutualStats(otherId: string) {
    // Mutual friends
    const otherFriendIds = new Set<string>();
    friendships.forEach((f) => {
      if (f.status !== 'accepted') return;
      if (f.requester_id === otherId) otherFriendIds.add(f.addressee_id);
      if (f.addressee_id === otherId) otherFriendIds.add(f.requester_id);
    });
    let mutualFriends = 0;
    friendIds.forEach((fid) => {
      if (otherFriendIds.has(fid)) mutualFriends += 1;
    });

    // Shared communities
    let sharedCommunities = 0;
    communityMembers.forEach((m) => {
      if (m.user_id === otherId && myCommunityIds.has(m.community_id)) {
        sharedCommunities += 1;
      }
    });

    return { mutualFriends, sharedCommunities };
  }

  const others = profiles
    .filter((p) => p.id !== currentUser.id)
    .map((p) => ({
      ...p,
      distanceKm: haversineKm(currentUser.lat, currentUser.lng, p.lat, p.lng),
      ...getMutualStats(p.id),
    }))
    .filter((p) => {
      if (radiusKm === null) return true;
      if (p.distanceKm === null) return false;
      return p.distanceKm <= radiusKm;
    })
    .sort((a, b) => {
      if (a.distanceKm === null && b.distanceKm === null) return 0;
      if (a.distanceKm === null) return 1;
      if (b.distanceKm === null) return -1;
      return a.distanceKm - b.distanceKm;
    });

  const recommended = others.filter((p) => !friendIds.has(p.id));
  const friends = others.filter((p) => friendIds.has(p.id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Top Controls: Radius Filter + Map/List Toggle */}
      <div className="reel-header-row">
        <div>
          <h1 className="section-title">Nearest People</h1>
          <p className="section-sub">
            Sorted by distance from {currentUser.location_name || 'your location'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {RADIUS_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                className={
                  radiusKm === opt.value ? 'btn-red btn-red-sm' : 'btn-outline btn-outline-sm'
                }
                onClick={() => onChangeRadius(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            id="toggle-map-btn"
            type="button"
            className={viewMode === 'map' ? 'btn-red btn-red-sm' : 'btn-outline btn-outline-sm'}
            onClick={() => setViewMode(viewMode === 'list' ? 'map' : 'list')}
          >
            {viewMode === 'list' ? (
              <>
                <MapIcon size={14} /> Map View
              </>
            ) : (
              <>
                <List size={14} /> List View
              </>
            )}
          </button>
        </div>
      </div>

      {/* Incoming Friend Requests */}
      {incomingRequests.length > 0 && (
        <section>
          <h2 className="section-title" style={{ fontSize: 17 }}>
            Incoming Friend Requests ({incomingRequests.length})
          </h2>
          <div className="cards-grid" style={{ marginTop: 10 }}>
            {incomingRequests.map((req) => {
              const requester = profileMap.get(req.requester_id);
              if (!requester) return null;
              return (
                <div key={req.id} className="card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <img
                      className="avatar"
                      src={
                        requester.avatar_url ||
                        `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                          requester.display_name
                        )}`
                      }
                      alt={requester.display_name}
                    />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{requester.display_name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        @{requester.username}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn-red btn-red-sm"
                      style={{ flex: 1 }}
                      onClick={() => onAcceptFriend(req.id)}
                    >
                      <Check size={14} /> Accept
                    </button>
                    <button
                      type="button"
                      className="btn-outline btn-outline-sm"
                      onClick={() => onDeclineFriend(req.id)}
                    >
                      <X size={14} /> Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {viewMode === 'map' ? (
        <NeighborhoodMap
          currentUser={currentUser}
          profiles={profiles}
          communities={communities}
          stories={stories}
          friendIds={friendIds}
          radiusKm={radiusKm}
          onAddFriend={onAddFriend}
          onOpenDM={onOpenDM}
        />
      ) : (
        <>
          <section>
            <h2 className="section-title" style={{ fontSize: 17 }}>
              Recommended Nearby ({recommended.length})
            </h2>

            {recommended.length === 0 ? (
              <div className="card" style={{ marginTop: 12 }}>
                <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                  No new people within {radiusKm ? `${radiusKm} km` : 'your area'}. Try expanding the radius filter!
                </p>
              </div>
            ) : (
              <div className="cards-grid">
                {recommended.map((person) => {
                  const isPending = outgoingPendingIds.has(person.id);
                  return (
                    <div key={person.id} className="card">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <img
                          className="avatar avatar-lg"
                          src={
                            person.avatar_url ||
                            `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                              person.display_name
                            )}`
                          }
                          alt={person.display_name}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 15 }}>{person.display_name}</div>
                          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                            @{person.username}
                          </div>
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

                      {(person.mutualFriends > 0 || person.sharedCommunities > 0) && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {person.mutualFriends > 0 && (
                            <span className="pill-tag" style={{ fontSize: 11 }}>
                              <Users size={11} color="var(--red)" />
                              {person.mutualFriends} mutual friend
                              {person.mutualFriends > 1 ? 's' : ''}
                            </span>
                          )}
                          {person.sharedCommunities > 0 && (
                            <span className="pill-tag" style={{ fontSize: 11 }}>
                              {person.sharedCommunities} shared communit
                              {person.sharedCommunities > 1 ? 'ies' : 'y'}
                            </span>
                          )}
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                        {isPending ? (
                          <button type="button" className="btn-outline btn-outline-sm" style={{ flex: 1 }} disabled>
                            <Clock size={14} />
                            Requested
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn-red btn-red-sm"
                            style={{ flex: 1 }}
                            onClick={() => onAddFriend(person.id)}
                          >
                            <UserPlus size={14} />
                            Add Friend
                          </button>
                        )}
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
                  );
                })}
              </div>
            )}
          </section>

          <section>
            <h2 className="section-title" style={{ fontSize: 17 }}>
              Your Friends ({friends.length})
            </h2>
            <p className="section-sub">
              Friends&apos; 24-hour disappearing stories appear in your feed
            </p>

            {friends.length === 0 ? (
              <div className="card" style={{ marginTop: 12 }}>
                <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                  No friends added yet. Add someone from Recommended Nearby above!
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
                          `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                            friend.display_name
                          )}`
                        }
                        alt={friend.display_name}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{friend.display_name}</div>
                        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                          @{friend.username}
                        </div>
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
        </>
      )}
    </div>
  );
}
