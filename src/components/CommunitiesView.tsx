'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Community, Post, Profile } from '@/lib/types';
import { formatDistance, formatRelativeTime } from '@/lib/geo';
import { Users, Plus, MapPin, Heart, MessageCircle, X, Check } from 'lucide-react';

interface CommunitiesViewProps {
  currentUser: Profile;
  communities: Community[];
  posts: Post[];
  onJoinCommunity: (communityId: string) => Promise<void>;
  onLeaveCommunity: (communityId: string) => Promise<void>;
  onToggleLike: (post: Post) => Promise<void>;
  onCommentToDM: (post: Post, content: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export default function CommunitiesView({
  currentUser,
  communities,
  posts,
  onJoinCommunity,
  onLeaveCommunity,
  onToggleLike,
  onCommentToDM,
  onRefresh,
}: CommunitiesViewProps) {
  const supabase = createClient();
  const myCreatedCommunity = communities.find((c) => c.creator_id === currentUser.id) || null;
  const joinedCommunities = communities.filter((c) => c.is_member);

  const [selectedCommunityId, setSelectedCommunityId] = useState<string>('all_joined');
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Neighborhood');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [dmFeedback, setDmFeedback] = useState<string | null>(null);

  const joinedIds = new Set(joinedCommunities.map((c) => c.id));
  const communityPosts = posts.filter((p) => {
    if (!p.community_id) return false;
    if (selectedCommunityId === 'all_joined') return joinedIds.has(p.community_id);
    return p.community_id === selectedCommunityId;
  });

  async function handleCreateCommunity(e: React.FormEvent) {
    e.preventDefault();
    if (myCreatedCommunity) {
      setCreateError('You can only create one community per account.');
      return;
    }
    setCreating(true);
    setCreateError(null);

    try {
      const { data: created, error: createErr } = await supabase
        .from('communities')
        .insert({
          creator_id: currentUser.id,
          name: name.trim(),
          category,
          description: description.trim(),
          lat: currentUser.lat,
          lng: currentUser.lng,
          location_name: currentUser.location_name || 'Local',
        })
        .select()
        .single();

      if (createErr) throw createErr;

      if (created) {
        await supabase.from('community_members').insert({
          community_id: created.id,
          user_id: currentUser.id,
        });
      }

      setName('');
      setDescription('');
      setShowCreate(false);
      await onRefresh();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create community');
    } finally {
      setCreating(false);
    }
  }

  async function handleQuickComment(post: Post) {
    const text = (commentInputs[post.id] || '').trim();
    if (!text) return;
    await onCommentToDM(post, text);
    setCommentInputs((prev) => ({ ...prev, [post.id]: '' }));
    if (post.author_id !== currentUser.id) {
      setDmFeedback(`Comment sent directly to @${post.author?.username}'s DMs!`);
      setTimeout(() => setDmFeedback(null), 3000);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {/* Header + 1 Community Per Account Rule */}
      <div className="reel-header-row">
        <div>
          <h1 className="section-title">Recommended Communities</h1>
          <p className="section-sub">
            Join local circles or create your own (1 community allowed per account)
          </p>
        </div>

        {myCreatedCommunity ? (
          <span className="pill-tag" style={{ borderColor: 'var(--red)', color: 'var(--red)' }}>
            <Check size={14} />
            Your Community: {myCreatedCommunity.name}
          </span>
        ) : (
          <button
            id="create-community-btn"
            type="button"
            className="btn-red"
            onClick={() => setShowCreate(true)}
          >
            <Plus size={16} />
            Create Community
          </button>
        )}
      </div>

      {/* Recommended Communities Grid */}
      <div className="cards-grid" style={{ marginTop: 0 }}>
        {communities.map((community) => (
          <div key={community.id} className="card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="pill-tag">{community.category}</span>
              <span style={{ fontSize: 12, color: 'var(--text-light)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MapPin size={12} color="var(--red)" />
                {formatDistance(community.distance_km)}
              </span>
            </div>

            <div>
              <h3 style={{ fontSize: 17, fontWeight: 800 }}>{community.name}</h3>
              {community.description && (
                <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 5, lineHeight: 1.45 }}>
                  {community.description}
                </p>
              )}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 'auto',
                paddingTop: 8,
                borderTop: '1px solid var(--border)',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
                <Users size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {community.member_count || 0} members
              </span>

              {community.is_member ? (
                <button
                  type="button"
                  className="btn-outline btn-outline-sm"
                  onClick={() => onLeaveCommunity(community.id)}
                >
                  <Check size={13} /> Joined
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-red btn-red-sm"
                  onClick={() => onJoinCommunity(community.id)}
                >
                  Join
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Joined Community Posts Feed */}
      <section>
        <div className="reel-header-row">
          <div>
            <h2 className="section-title">Joined Community Posts</h2>
            <p className="section-sub">
              Posts shared by members in the communities you&apos;ve joined
            </p>
          </div>

          {joinedCommunities.length > 0 && (
            <select
              className="input"
              style={{ width: 'auto', minWidth: 200 }}
              value={selectedCommunityId}
              onChange={(e) => setSelectedCommunityId(e.target.value)}
            >
              <option value="all_joined">All Joined Communities</option>
              {joinedCommunities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {dmFeedback && (
          <div
            style={{
              marginBottom: 12,
              padding: '10px 14px',
              borderRadius: 10,
              background: 'var(--red-soft)',
              border: '1px solid var(--red-border)',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {dmFeedback}
          </div>
        )}

        {joinedCommunities.length === 0 ? (
          <div className="card">
            <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
              Join a community above to view posts from its members!
            </p>
          </div>
        ) : communityPosts.length === 0 ? (
          <div className="card">
            <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
              No posts in your joined communities yet. Share a photo from the Feed tab and tag your community!
            </p>
          </div>
        ) : (
          <div className="cards-grid">
            {communityPosts.map((post) => (
              <article key={post.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <img
                  src={post.image_url}
                  alt={post.caption}
                  style={{ width: '100%', height: 260, objectFit: 'cover' }}
                />
                <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <img
                        className="avatar"
                        style={{ width: 32, height: 32 }}
                        src={
                          post.author?.avatar_url ||
                          `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                            post.author?.display_name || 'U'
                          )}`
                        }
                        alt=""
                      />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{post.author?.display_name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-light)' }}>
                          {post.community?.name} · {formatRelativeTime(post.created_at)}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className={post.liked_by_me ? 'btn-red btn-red-sm' : 'btn-outline btn-outline-sm'}
                      onClick={() => onToggleLike(post)}
                    >
                      <Heart size={13} fill={post.liked_by_me ? '#fff' : 'none'} />
                      <span>{post.like_count || 0}</span>
                    </button>
                  </div>

                  {post.caption && (
                    <p style={{ fontSize: 14, lineHeight: 1.45 }}>{post.caption}</p>
                  )}

                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <input
                      className="input"
                      style={{ padding: '8px 10px', fontSize: 13 }}
                      type="text"
                      placeholder="Comment (sent to DM)..."
                      value={commentInputs[post.id] || ''}
                      onChange={(e) =>
                        setCommentInputs((prev) => ({ ...prev, [post.id]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      className="btn-red btn-red-sm"
                      onClick={() => handleQuickComment(post)}
                    >
                      <MessageCircle size={14} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Create Community Modal (1 per account) */}
      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 800 }}>Create Your Community</h2>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Each Circle account can create 1 local community.
                </p>
              </div>
              <button
                type="button"
                className="btn-outline btn-outline-sm"
                onClick={() => setShowCreate(false)}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateCommunity} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="label" htmlFor="comm-name">
                  Community Name
                </label>
                <input
                  id="comm-name"
                  className="input"
                  type="text"
                  placeholder="Sunday Coffee Walkers"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="label" htmlFor="comm-category">
                  Category
                </label>
                <select
                  id="comm-category"
                  className="input"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="Neighborhood">Neighborhood</option>
                  <option value="Photography">Photography</option>
                  <option value="Fitness & Coffee">Fitness & Coffee</option>
                  <option value="Food & Music">Food & Music</option>
                  <option value="Arts & Books">Arts & Books</option>
                </select>
              </div>

              <div>
                <label className="label" htmlFor="comm-desc">
                  Description
                </label>
                <textarea
                  id="comm-desc"
                  className="input"
                  rows={3}
                  placeholder="What brings your local circle together?"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              {createError && (
                <div style={{ color: '#b91c1c', fontSize: 13, fontWeight: 600 }}>{createError}</div>
              )}

              <button type="submit" className="btn-red" disabled={creating}>
                {creating ? 'Creating...' : 'Create Community'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
