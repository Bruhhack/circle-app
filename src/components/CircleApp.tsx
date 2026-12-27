'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { haversineKm, reverseGeocodeName } from '@/lib/geo';
import {
  AppTab,
  Community,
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

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [stories, setStories] = useState<Story[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [messages, setMessages] = useState<DMMessage[]>([]);

  const loadAllData = useCallback(
    async (uid: string) => {
      // 1. Ensure current user profile exists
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
        const fallbackUsername =
          `${(meta.username || fallbackName).toLowerCase().replace(/[^a-z0-9_]/g, '')}_${uid.slice(0, 4)}`;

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

      // If no location yet, stop here until LocationGate completes
      if (myProfile.lat === null || myProfile.lng === null) {
        return;
      }

      // 2. Load all data in parallel
      const [
        profilesRes,
        friendshipsRes,
        storiesRes,
        communitiesRes,
        membersRes,
        postsRes,
        likesRes,
        commentsRes,
        dmsRes,
      ] = await Promise.all([
        supabase.from('profiles').select('*'),
        supabase
          .from('friendships')
          .select('*')
          .or(`requester_id.eq.${uid},addressee_id.eq.${uid}`)
          .eq('status', 'accepted'),
        supabase
          .from('stories')
          .select('*, author:profiles!stories_author_id_fkey(*)')
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false }),
        supabase.from('communities').select('*').order('created_at', { ascending: false }),
        supabase.from('community_members').select('*'),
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

      const fIds = new Set<string>();
      ((friendshipsRes.data as Friendship[]) || []).forEach((f) => {
        if (f.requester_id === uid) fIds.add(f.addressee_id);
        if (f.addressee_id === uid) fIds.add(f.requester_id);
      });
      setFriendIds(fIds);

      setStories((storiesRes.data as Story[]) || []);

      // Communities with member counts + distance
      const memberRows = (membersRes.data as { community_id: string; user_id: string }[]) || [];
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

      // Posts with likes, comment counts, and nearest-person distance sorting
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

  // Realtime DMs subscription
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
    await supabase.from('friendships').upsert(
      {
        requester_id: userId,
        addressee_id: targetUserId,
        status: 'accepted',
      },
      { onConflict: 'requester_id,addressee_id' }
    );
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

  async function handleSendDM(recipientId: string, content: string, postId?: string | null) {
    if (!userId || !content.trim()) return;
    await supabase.from('dm_messages').insert({
      sender_id: userId,
      recipient_id: recipientId,
      content: content.trim(),
      post_id: postId || null,
    });
    await loadAllData(userId);
  }

  async function handleCommentToDM(post: Post, content: string) {
    if (!userId || !content.trim()) return;
    await supabase.from('post_comments').insert({
      post_id: post.id,
      author_id: userId,
      content: content.trim(),
    });

    // Directly forward comment to the post author's DMs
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
            <span>Reel & Stories</span>
          </button>

          <button
            type="button"
            className={`nav-item ${tab === 'nearby' ? 'active' : ''}`}
            onClick={() => setTab('nearby')}
          >
            <Compass size={18} />
            <span>Nearest People</span>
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
            {messages.length > 0 && <span className="nav-badge">{messages.length}</span>}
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
              />
              <ReelFeed
                currentUser={currentUser}
                posts={posts}
                friendIds={friendIds}
                joinedCommunities={joinedCommunities}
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
              friendIds={friendIds}
              onAddFriend={handleAddFriend}
              onRemoveFriend={handleRemoveFriend}
              onOpenDM={openDMWith}
            />
          )}

          {tab === 'communities' && (
            <CommunitiesView
              currentUser={currentUser}
              communities={communities}
              posts={posts}
              onJoinCommunity={handleJoinCommunity}
              onLeaveCommunity={handleLeaveCommunity}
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
              onSendDM={(rid, content) => handleSendDM(rid, content)}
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
          <span>DMs</span>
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
