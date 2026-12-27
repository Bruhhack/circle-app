'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { haversineKm, reverseGeocodeName } from '@/lib/geo';
import {
  AppTab,
  Community,
  CommunityEvent,
  DMMessage,
  Friendship,
  Post,
  Profile,
  Story,
} from '@/lib/types';
import AuthView from './AuthView';
import LocationGate from './LocationGate';
import StoriesBar from './StoriesBar';
import ReelFeed from './ReelFeed';
import NearbyPeople from './NearbyPeople';
import CommunitiesView from './CommunitiesView';
import DMsView from './DMsView';
import EditProfileModal from './EditProfileModal';
import {
  Flame,
  MapPin,
  Users,
  MessageSquare,
  LogOut,
  Compass,
  Pencil,
} from 'lucide-react';

export default function CircleApp() {
  const supabase = createClient();

  const [authChecked, setAuthChecked] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);

  const [tab, setTab] = useState<AppTab>('feed');
  const [activeDmPartnerId, setActiveDmPartnerId] = useState<string | null>(null);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [radiusKm, setRadiusKm] = useState<number | null>(null);

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [stories, setStories] = useState<Story[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [communityMembers, setCommunityMembers] = useState<
    { community_id: string; user_id: string }[]
  >([]);
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [messages, setMessages] = useState<DMMessage[]>([]);

  const loadAllData = useCallback(
    async (uid: string) => {
      let { data: myProfile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', uid)
        .maybeSingle();

      if (!myProfile) {
        const { data: userRes } = await supabase.auth.getUser();
        const meta = userRes.user?.user_metadata || {};
        const fallbackName =
          meta.display_name || userRes.user?.email?.split('@')[0] || 'Circle User';
        const fallbackUsername = `${(meta.username || fallbackName)
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '')}_${uid.slice(0, 4)}`;

        const { data: inserted } = await supabase
          .from('profiles')
          .upsert(
            {
              id: uid,
              username: fallbackUsername,
              display_name: fallbackName,
              avatar_url: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                fallbackName
              )}&backgroundColor=e5192d`,
            },
            { onConflict: 'id' }
          )
          .select()
          .single();
        myProfile = inserted;
      }

      if (!myProfile) return;
      setCurrentUser(myProfile as Profile);

      if (myProfile.lat === null || myProfile.lng === null) {
        return;
      }

      const [
        profilesRes,
        friendshipsRes,
        storiesRes,
        storyViewsRes,
        communitiesRes,
        membersRes,
        eventsRes,
        rsvpsRes,
        postsRes,
        likesRes,
        commentsRes,
        dmsRes,
      ] = await Promise.all([
        supabase.from('profiles').select('*'),
        supabase
          .from('friendships')
          .select('*')
          .or(`requester_id.eq.${uid},addressee_id.eq.${uid}`),
        supabase
          .from('stories')
          .select('*, author:profiles!stories_author_id_fkey(*)')
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false }),
        supabase
          .from('story_views')
          .select('*, viewer:profiles!story_views_viewer_id_fkey(*)'),
        supabase.from('communities').select('*').order('created_at', { ascending: false }),
        supabase.from('community_members').select('*'),
        supabase
          .from('community_events')
          .select('*, community:communities!community_events_community_id_fkey(*)')
          .gte('starts_at', new Date(Date.now() - 86400000).toISOString())
          .order('starts_at', { ascending: true }),
        supabase.from('event_rsvps').select('event_id, user_id'),
        supabase
          .from('posts')
          .select(
            '*, author:profiles!posts_author_id_fkey(*), community:communities!posts_community_id_fkey(*)'
          )
          .order('created_at', { ascending: false }),
        supabase.from('post_likes').select('post_id, user_id'),
        supabase.from('post_comments').select('post_id'),
        supabase
          .from('dm_messages')
          .select('*, post:posts(*)')
          .or(`sender_id.eq.${uid},recipient_id.eq.${uid}`)
          .order('created_at', { ascending: true }),
      ]);

      const allProfiles = (profilesRes.data as Profile[]) || [];
      setProfiles(allProfiles);

      const allFriendships = (friendshipsRes.data as Friendship[]) || [];
      setFriendships(allFriendships);

      const fIds = new Set<string>();
      allFriendships.forEach((f) => {
        if (f.status !== 'accepted') return;
        if (f.requester_id === uid) fIds.add(f.addressee_id);
        if (f.addressee_id === uid) fIds.add(f.requester_id);
      });
      setFriendIds(fIds);

      // Enrich stories with view counts & viewers
      const viewRows =
        (storyViewsRes.data as { story_id: string; viewer_id: string; viewer?: Profile }[]) ||
        [];
      const storyViewersMap = new Map<string, Profile[]>();
      const myViewedStories = new Set<string>();
      viewRows.forEach((v) => {
        if (v.viewer_id === uid) myViewedStories.add(v.story_id);
        const arr = storyViewersMap.get(v.story_id) || [];
        if (v.viewer && v.viewer_id !== uid) arr.push(v.viewer);
        storyViewersMap.set(v.story_id, arr);
      });

      const enrichedStories = ((storiesRes.data as Story[]) || []).map((s) => {
        const viewers = storyViewersMap.get(s.id) || [];
        return {
          ...s,
          viewers,
          view_count: viewers.length,
          viewed_by_me: myViewedStories.has(s.id),
        };
      });
      setStories(enrichedStories);

      // Communities
      const memberRows =
        (membersRes.data as { community_id: string; user_id: string }[]) || [];
      setCommunityMembers(memberRows);

      const countMap = new Map<string, number>();
      const myJoinedSet = new Set<string>();
      memberRows.forEach((m) => {
        countMap.set(m.community_id, (countMap.get(m.community_id) || 0) + 1);
        if (m.user_id === uid) myJoinedSet.add(m.community_id);
      });

      const enrichedCommunities = ((communitiesRes.data as Community[]) || [])
        .map((c) => ({
          ...c,
          member_count: countMap.get(c.id) || 0,
          is_member: myJoinedSet.has(c.id),
          distance_km: haversineKm(myProfile.lat, myProfile.lng, c.lat, c.lng),
        }))
        .sort((a, b) => {
          if (a.distance_km === null && b.distance_km === null) return 0;
          if (a.distance_km === null) return 1;
          if (b.distance_km === null) return -1;
          return a.distance_km - b.distance_km;
        });
      setCommunities(enrichedCommunities);

      // Events & RSVPs
      const rsvpRows = (rsvpsRes.data as { event_id: string; user_id: string }[]) || [];
      const rsvpCountMap = new Map<string, number>();
      const myRsvpSet = new Set<string>();
      rsvpRows.forEach((r) => {
        rsvpCountMap.set(r.event_id, (rsvpCountMap.get(r.event_id) || 0) + 1);
        if (r.user_id === uid) myRsvpSet.add(r.event_id);
      });

      const enrichedEvents = ((eventsRes.data as CommunityEvent[]) || []).map((ev) => ({
        ...ev,
        rsvp_count: rsvpCountMap.get(ev.id) || 0,
        rsvped_by_me: myRsvpSet.has(ev.id),
      }));
      setEvents(enrichedEvents);

      // Posts
      const likeRows = (likesRes.data as { post_id: string; user_id: string }[]) || [];
      const likeCounts = new Map<string, number>();
      const myLikedPosts = new Set<string>();
      likeRows.forEach((l) => {
        likeCounts.set(l.post_id, (likeCounts.get(l.post_id) || 0) + 1);
        if (l.user_id === uid) myLikedPosts.add(l.post_id);
      });

      const commentCounts = new Map<string, number>();
      ((commentsRes.data as { post_id: string }[]) || []).forEach((c) => {
        commentCounts.set(c.post_id, (commentCounts.get(c.post_id) || 0) + 1);
      });

      const enrichedPosts = ((postsRes.data as Post[]) || [])
        .map((p) => {
          const targetLat = p.author?.lat ?? p.lat;
          const targetLng = p.author?.lng ?? p.lng;
          return {
            ...p,
            like_count: likeCounts.get(p.id) || 0,
            comment_count: commentCounts.get(p.id) || 0,
            liked_by_me: myLikedPosts.has(p.id),
            distance_km: haversineKm(myProfile.lat, myProfile.lng, targetLat, targetLng),
          };
        })
        .sort((a, b) => {
          const da = a.distance_km ?? 99999;
          const db = b.distance_km ?? 99999;
          if (Math.abs(da - db) > 0.5) return da - db;
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        });
      setPosts(enrichedPosts);

      setMessages((dmsRes.data as DMMessage[]) || []);
    },
    [supabase]
  );

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const uid = data.session?.user?.id || null;
      setUserId(uid);
      setAuthChecked(true);
      if (uid) loadAllData(uid);
    });

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user?.id || null;
      setUserId(uid);
      if (uid) {
        loadAllData(uid);
      } else {
        setCurrentUser(null);
      }
    });

    return () => {
      mounted = false;
      authSub.subscription.unsubscribe();
    };
  }, [supabase, loadAllData]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`dm-realtime-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'dm_messages' },
        (payload) => {
          const row = payload.new as DMMessage;
          if (row.sender_id === userId || row.recipient_id === userId) {
            loadAllData(userId);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, supabase, loadAllData]);

  async function handleSaveLocation(lat: number, lng: number, locationName: string) {
    if (!userId) return;
    const { error } = await supabase
      .from('profiles')
      .update({
        lat,
        lng,
        location_name: locationName,
        location_updated_at: new Date().toISOString(),
      })
      .eq('id', userId);
    if (error) throw error;
    await loadAllData(userId);
  }

  async function handleRefreshGPS() {
    if (!navigator.geolocation || !userId) return;
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const name = await reverseGeocodeName(pos.coords.latitude, pos.coords.longitude);
      await handleSaveLocation(pos.coords.latitude, pos.coords.longitude, name);
    });
  }

  async function handleAddFriend(targetUserId: string) {
    if (!userId || targetUserId === userId) return;
    // Demo seeded users auto-accept so stories/friends work immediately; real users receive a pending request
    const isSeededDemo = targetUserId.startsWith('11111111-');
    await supabase.from('friendships').upsert(
      {
        requester_id: userId,
        addressee_id: targetUserId,
        status: isSeededDemo ? 'accepted' : 'pending',
      },
      { onConflict: 'requester_id,addressee_id' }
    );
    await loadAllData(userId);
  }

  async function handleAcceptFriend(friendshipId: string) {
    if (!userId) return;
    await supabase.from('friendships').update({ status: 'accepted' }).eq('id', friendshipId);
    await loadAllData(userId);
  }

  async function handleDeclineFriend(friendshipId: string) {
    if (!userId) return;
    await supabase.from('friendships').delete().eq('id', friendshipId);
    await loadAllData(userId);
  }

  async function handleRemoveFriend(targetUserId: string) {
    if (!userId) return;
    await supabase
      .from('friendships')
      .delete()
      .or(
        `and(requester_id.eq.${userId},addressee_id.eq.${targetUserId}),and(requester_id.eq.${targetUserId},addressee_id.eq.${userId})`
      );
    await loadAllData(userId);
  }

  async function handleRecordStoryView(storyId: string) {
    if (!userId) return;
    await supabase.from('story_views').upsert(
      { story_id: storyId, viewer_id: userId },
      { onConflict: 'story_id,viewer_id' }
    );
  }

  async function handleToggleLike(post: Post) {
    if (!userId) return;
    if (post.liked_by_me) {
      await supabase
        .from('post_likes')
        .delete()
        .eq('post_id', post.id)
        .eq('user_id', userId);
    } else {
      await supabase.from('post_likes').insert({
        post_id: post.id,
        user_id: userId,
      });
    }
    await loadAllData(userId);
  }

  async function handleSendDM(
    recipientId: string,
    content: string,
    postId?: string | null,
    mediaUrl?: string | null,
    mediaType?: 'image' | 'audio' | null
  ) {
    if (!userId || !content.trim()) return;
    await supabase.from('dm_messages').insert({
      sender_id: userId,
      recipient_id: recipientId,
      content: content.trim(),
      post_id: postId || null,
      media_url: mediaUrl || null,
      media_type: mediaType || null,
    });
    await loadAllData(userId);
  }

  async function handleMarkThreadRead(partnerId: string) {
    if (!userId) return;
    await supabase
      .from('dm_messages')
      .update({ is_read: true })
      .eq('sender_id', partnerId)
      .eq('recipient_id', userId)
      .eq('is_read', false);
    await loadAllData(userId);
  }

  async function handleCommentToDM(post: Post, content: string) {
    if (!userId || !content.trim()) return;
    await supabase.from('post_comments').insert({
      post_id: post.id,
      author_id: userId,
      content: content.trim(),
    });

    if (post.author_id !== userId) {
      await supabase.from('dm_messages').insert({
        sender_id: userId,
        recipient_id: post.author_id,
        content: content.trim(),
        post_id: post.id,
      });
    }
    await loadAllData(userId);
  }

  async function handleJoinCommunity(communityId: string) {
    if (!userId) return;
    await supabase.from('community_members').upsert(
      { community_id: communityId, user_id: userId },
      { onConflict: 'community_id,user_id' }
    );
    await loadAllData(userId);
  }

  async function handleLeaveCommunity(communityId: string) {
    if (!userId) return;
    await supabase
      .from('community_members')
      .delete()
      .eq('community_id', communityId)
      .eq('user_id', userId);
    await loadAllData(userId);
  }

  async function handleToggleRSVP(event: CommunityEvent) {
    if (!userId) return;
    if (event.rsvped_by_me) {
      await supabase
        .from('event_rsvps')
        .delete()
        .eq('event_id', event.id)
        .eq('user_id', userId);
    } else {
      await supabase.from('event_rsvps').insert({
        event_id: event.id,
        user_id: userId,
      });
    }
    await loadAllData(userId);
  }

  function openDMWith(targetUserId: string) {
    setActiveDmPartnerId(targetUserId);
    setTab('dms');
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setUserId(null);
    setCurrentUser(null);
  }

  if (!authChecked) {
    return (
      <div className="center-screen">
        <div className="brand-mark">
          <span className="brand-dot" />
          <span>Circle</span>
        </div>
      </div>
    );
  }

  if (!userId) {
    return (
      <AuthView
        onSuccess={() => {
          supabase.auth.getSession().then(({ data }) => {
            if (data.session?.user?.id) {
              setUserId(data.session.user.id);
              loadAllData(data.session.user.id);
            }
          });
        }}
      />
    );
  }

  if (!currentUser || currentUser.lat === null || currentUser.lng === null) {
    return <LocationGate onLocationSaved={handleSaveLocation} />;
  }

  const joinedCommunities = communities.filter((c) => c.is_member);
  const unreadDmCount = messages.filter(
    (m) => m.recipient_id === userId && !m.is_read
  ).length;
  const pendingRequestsCount = friendships.filter(
    (f) => f.addressee_id === userId && f.status === 'pending'
  ).length;

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="brand-mark">
          <span className="brand-dot" />
          <span>Circle</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="header-location-pill"
            onClick={handleRefreshGPS}
            title="Update your location"
          >
            <MapPin size={14} color="var(--red)" />
            <span>{currentUser.location_name || 'Nearby'}</span>
          </button>

          <button
            id="header-edit-profile-btn"
            type="button"
            className="btn-outline btn-outline-sm"
            onClick={() => setShowEditProfile(true)}
            title="Edit your profile"
          >
            <Pencil size={13} />
            <span>Profile</span>
          </button>

          <button
            id="signout-btn"
            type="button"
            className="btn-red btn-red-sm"
            onClick={handleSignOut}
          >
            <LogOut size={14} />
            <span>Log Out</span>
          </button>
        </div>
      </header>

      <div className="app-body">
        <aside className="side-nav" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-item ${tab === 'feed' ? 'active' : ''}`}
            onClick={() => setTab('feed')}
          >
            <Flame size={18} />
            <span>Reel &amp; Stories</span>
          </button>

          <button
            type="button"
            className={`nav-item ${tab === 'nearby' ? 'active' : ''}`}
            onClick={() => setTab('nearby')}
          >
            <Compass size={18} />
            <span>Nearest People</span>
            {pendingRequestsCount > 0 && (
              <span className="nav-badge">{pendingRequestsCount}</span>
            )}
          </button>

          <button
            type="button"
            className={`nav-item ${tab === 'communities' ? 'active' : ''}`}
            onClick={() => setTab('communities')}
          >
            <Users size={18} />
            <span>Communities</span>
          </button>

          <button
            type="button"
            className={`nav-item ${tab === 'dms' ? 'active' : ''}`}
            onClick={() => setTab('dms')}
          >
            <MessageSquare size={18} />
            <span>DMs</span>
            {unreadDmCount > 0 && <span className="nav-badge">{unreadDmCount}</span>}
          </button>

          <div
            style={{
              marginTop: 'auto',
              padding: 14,
              borderRadius: 14,
              border: '1px solid var(--border)',
              background: 'var(--surface-subtle)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <img
                className="avatar"
                src={
                  currentUser.avatar_url ||
                  `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                    currentUser.display_name
                  )}`
                }
                alt={currentUser.display_name}
              />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {currentUser.display_name}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  @{currentUser.username}
                </div>
              </div>
            </div>
            <button
              id="sidebar-edit-profile-btn"
              type="button"
              className="btn-red btn-red-sm"
              style={{ width: '100%', marginTop: 10 }}
              onClick={() => setShowEditProfile(true)}
            >
              <Pencil size={13} />
              Edit Profile
            </button>
          </div>
        </aside>

        <main className="main-content">
          {tab === 'feed' && (
            <>
              <StoriesBar
                currentUser={currentUser}
                stories={stories}
                friendIds={friendIds}
                onRefresh={() => loadAllData(userId)}
                onSendDM={(rid, content) => handleSendDM(rid, content)}
                onRecordStoryView={handleRecordStoryView}
              />
              <ReelFeed
                currentUser={currentUser}
                posts={posts}
                friendIds={friendIds}
                joinedCommunities={joinedCommunities}
                radiusKm={radiusKm}
                onChangeRadius={setRadiusKm}
                onToggleLike={handleToggleLike}
                onAddFriend={handleAddFriend}
                onCommentToDM={handleCommentToDM}
                onRefresh={() => loadAllData(userId)}
                onOpenDM={openDMWith}
              />
            </>
          )}

          {tab === 'nearby' && (
            <NearbyPeople
              currentUser={currentUser}
              profiles={profiles}
              friendships={friendships}
              friendIds={friendIds}
              communities={communities}
              communityMembers={communityMembers}
              stories={stories}
              radiusKm={radiusKm}
              onChangeRadius={setRadiusKm}
              onAddFriend={handleAddFriend}
              onAcceptFriend={handleAcceptFriend}
              onDeclineFriend={handleDeclineFriend}
              onRemoveFriend={handleRemoveFriend}
              onOpenDM={openDMWith}
            />
          )}

          {tab === 'communities' && (
            <CommunitiesView
              currentUser={currentUser}
              communities={communities}
              events={events}
              posts={posts}
              onJoinCommunity={handleJoinCommunity}
              onLeaveCommunity={handleLeaveCommunity}
              onToggleRSVP={handleToggleRSVP}
              onToggleLike={handleToggleLike}
              onCommentToDM={handleCommentToDM}
              onRefresh={() => loadAllData(userId)}
            />
          )}

          {tab === 'dms' && (
            <DMsView
              currentUser={currentUser}
              profiles={profiles}
              messages={messages}
              activePartnerId={activeDmPartnerId}
              onSelectPartner={setActiveDmPartnerId}
              onSendDM={handleSendDM}
              onMarkThreadRead={handleMarkThreadRead}
            />
          )}
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'feed' ? 'active' : ''}`}
          onClick={() => setTab('feed')}
        >
          <Flame size={20} />
          <span>Reel</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'nearby' ? 'active' : ''}`}
          onClick={() => setTab('nearby')}
        >
          <Compass size={20} />
          <span>Nearby</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'communities' ? 'active' : ''}`}
          onClick={() => setTab('communities')}
        >
          <Users size={20} />
          <span>Communities</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'dms' ? 'active' : ''}`}
          onClick={() => setTab('dms')}
        >
          <MessageSquare size={20} />
          <span>DMs{unreadDmCount > 0 ? ` (${unreadDmCount})` : ''}</span>
        </button>
      </nav>

      {showEditProfile && (
        <EditProfileModal
          profile={currentUser}
          onClose={() => setShowEditProfile(false)}
          onSaved={() => loadAllData(userId)}
        />
      )}
    </div>
  );
}
