'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Community, CommunityEvent, Post, Profile } from '@/lib/types';
import { formatDistance, formatRelativeTime } from '@/lib/geo';
import {
  Users,
  Plus,
  MapPin,
  Heart,
  MessageCircle,
  X,
  Check,
  Calendar,
  Pin,
  Trash2,
  Pencil,
} from 'lucide-react';

interface CommunitiesViewProps {
  currentUser: Profile;
  communities: Community[];
  events: CommunityEvent[];
  posts: Post[];
  onJoinCommunity: (communityId: string) => Promise<void>;
  onLeaveCommunity: (communityId: string) => Promise<void>;
  onToggleRSVP: (event: CommunityEvent) => Promise<void>;
  onToggleLike: (post: Post) => Promise<void>;
  onCommentToDM: (post: Post, content: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export default function CommunitiesView({
  currentUser,
  communities,
  events,
  posts,
  onJoinCommunity,
  onLeaveCommunity,
  onToggleRSVP,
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

  // Owner Edit Community Modal
  const [editingComm, setEditingComm] = useState<Community | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('Neighborhood');
  const [editDesc, setEditDesc] = useState('');
  const [editCoverFile, setEditCoverFile] = useState<File | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Host Event Modal
  const [showHostEvent, setShowHostEvent] = useState(false);
  const [eventCommId, setEventCommId] = useState('');
  const [eventTitle, setEventTitle] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventStartsAt, setEventStartsAt] = useState('');
  const [creatingEvent, setCreatingEvent] = useState(false);

  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [dmFeedback, setDmFeedback] = useState<string | null>(null);

  const joinedIds = new Set(joinedCommunities.map((c) => c.id));
  const pinnedPostIds = new Set(
    communities.map((c) => c.pinned_post_id).filter(Boolean) as string[]
  );

  const communityPosts = posts
    .filter((p) => {
      if (!p.community_id) return false;
      if (selectedCommunityId === 'all_joined') return joinedIds.has(p.community_id);
      return p.community_id === selectedCommunityId;
    })
    .sort((a, b) => {
      const aPinned = pinnedPostIds.has(a.id) ? 1 : 0;
      const bPinned = pinnedPostIds.has(b.id) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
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

  function openEditCommunity(c: Community) {
    setEditingComm(c);
    setEditName(c.name);
    setEditCategory(c.category);
    setEditDesc(c.description);
    setEditCoverFile(null);
  }

  async function handleSaveCommunityEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingComm) return;
    setSavingEdit(true);
    try {
      let coverUrl = editingComm.cover_url;
      if (editCoverFile) {
        const ext = editCoverFile.name.split('.').pop() || 'jpg';
        const path = `${currentUser.id}/communities/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('media')
          .upload(path, editCoverFile, { upsert: true });
        if (upErr) throw upErr;
        const { data: urlData } = supabase.storage.from('media').getPublicUrl(path);
        coverUrl = urlData.publicUrl;
      }

      await supabase
        .from('communities')
        .update({
          name: editName.trim(),
          category: editCategory,
          description: editDesc.trim(),
          cover_url: coverUrl,
        })
        .eq('id', editingComm.id);

      setEditingComm(null);
      await onRefresh();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleHostEvent(e: React.FormEvent) {
    e.preventDefault();
    const targetComm = eventCommId || joinedCommunities[0]?.id;
    if (!targetComm || !eventTitle.trim() || !eventStartsAt) return;
    setCreatingEvent(true);
    try {
      const { data: created } = await supabase
        .from('community_events')
        .insert({
          community_id: targetComm,
          creator_id: currentUser.id,
          title: eventTitle.trim(),
          description: eventDesc.trim(),
          location_name: eventLocation.trim() || currentUser.location_name || 'Local',
          starts_at: new Date(eventStartsAt).toISOString(),
        })
        .select()
        .single();

      if (created) {
        await supabase.from('event_rsvps').insert({
          event_id: created.id,
          user_id: currentUser.id,
        });
      }

      setEventTitle('');
      setEventDesc('');
      setEventLocation('');
      setEventStartsAt('');
      setShowHostEvent(false);
      await onRefresh();
    } finally {
      setCreatingEvent(false);
    }
  }

  async function handleTogglePinPost(post: Post) {
    if (!post.community_id || !myCreatedCommunity) return;
    const isPinned = myCreatedCommunity.pinned_post_id === post.id;
    await supabase
      .from('communities')
      .update({ pinned_post_id: isPinned ? null : post.id })
      .eq('id', myCreatedCommunity.id);
    await onRefresh();
  }

  async function handleDeletePost(postId: string) {
    await supabase.from('posts').delete().eq('id', postId);
    await onRefresh();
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="pill-tag" style={{ borderColor: 'var(--red)', color: 'var(--red)' }}>
              <Check size={14} />
              Your Community: {myCreatedCommunity.name}
            </span>
            <button
              type="button"
              className="btn-outline btn-outline-sm"
              onClick={() => openEditCommunity(myCreatedCommunity)}
            >
              <Pencil size={13} /> Edit
            </button>
          </div>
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
          <div key={community.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
            {community.cover_url && (
              <img
                src={community.cover_url}
                alt={community.name}
                style={{ width: '100%', height: 120, objectFit: 'cover' }}
              />
            )}
            <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span className="pill-tag">{community.category}</span>
                <span
                  style={{
                    fontSize: 12,
                    color: 'var(--text-light)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <MapPin size={12} color="var(--red)" />
                  {formatDistance(community.distance_km)}
                </span>
              </div>

              <div>
                <h3 style={{ fontSize: 17, fontWeight: 800 }}>{community.name}</h3>
                {community.description && (
                  <p
                    style={{
                      fontSize: 13,
                      color: 'var(--text-muted)',
                      marginTop: 5,
                      lineHeight: 1.45,
                    }}
                  >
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
          </div>
        ))}
      </div>

      {/* Upcoming Community Events & RSVPs */}
      <section>
        <div className="reel-header-row">
          <div>
            <h2 className="section-title">Local Events &amp; Meetups</h2>
            <p className="section-sub">
              Upcoming neighborhood hangouts hosted by local communities
            </p>
          </div>
          {joinedCommunities.length > 0 && (
            <button
              id="host-event-btn"
              type="button"
              className="btn-red btn-red-sm"
              onClick={() => {
                setEventCommId(joinedCommunities[0].id);
                setShowHostEvent(true);
              }}
            >
              <Calendar size={14} /> Host Event
            </button>
          )}
        </div>

        {events.length === 0 ? (
          <div className="card" style={{ marginTop: 12 }}>
            <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
              No upcoming events yet. Join a community and host the first local meetup!
            </p>
          </div>
        ) : (
          <div className="cards-grid" style={{ marginTop: 12 }}>
            {events.map((ev) => (
              <div key={ev.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="pill-tag" style={{ color: 'var(--red)', borderColor: 'var(--red-border)' }}>
                    <Calendar size={12} />
                    {new Date(ev.starts_at).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                    {ev.rsvp_count || 0} going
                  </span>
                </div>

                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 800 }}>{ev.title}</h3>
                  {ev.community && (
                    <div style={{ fontSize: 12, color: 'var(--red)', fontWeight: 600, marginTop: 2 }}>
                      {ev.community.name}
                    </div>
                  )}
                  {ev.description && (
                    <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.45 }}>
                      {ev.description}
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
                  <span style={{ fontSize: 12, color: 'var(--text-light)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <MapPin size={12} /> {ev.location_name || 'Local'}
                  </span>
                  <button
                    type="button"
                    className={ev.rsvped_by_me ? 'btn-outline btn-outline-sm' : 'btn-red btn-red-sm'}
                    onClick={() => onToggleRSVP(ev)}
                  >
                    {ev.rsvped_by_me ? (
                      <>
                        <Check size={13} /> Going
                      </>
                    ) : (
                      'RSVP'
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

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
              No posts in your joined communities yet. Share a photo from the Reel tab and tag your
              community!
            </p>
          </div>
        ) : (
          <div className="cards-grid">
            {communityPosts.map((post) => {
              const isOwner = myCreatedCommunity?.id === post.community_id;
              const isPinned = myCreatedCommunity?.pinned_post_id === post.id || pinnedPostIds.has(post.id);

              return (
                <article key={post.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ position: 'relative' }}>
                    {post.media_type === 'video' ? (
                      <video
                        src={post.image_url}
                        controls
                        playsInline
                        style={{ width: '100%', height: 260, objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      <img
                        src={post.image_url}
                        alt={post.caption}
                        style={{ width: '100%', height: 260, objectFit: 'cover', display: 'block' }}
                      />
                    )}
                    {isPinned && (
                      <span
                        className="pill-tag"
                        style={{
                          position: 'absolute',
                          top: 10,
                          left: 10,
                          background: 'var(--red)',
                          color: '#ffffff',
                          borderColor: 'var(--red)',
                        }}
                      >
                        <Pin size={11} /> Pinned
                      </span>
                    )}
                  </div>

                  <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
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
                          <div style={{ fontSize: 13, fontWeight: 700 }}>
                            {post.author?.display_name}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-light)' }}>
                            {post.community?.name} · {formatRelativeTime(post.created_at)}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        className={
                          post.liked_by_me ? 'btn-red btn-red-sm' : 'btn-outline btn-outline-sm'
                        }
                        onClick={() => onToggleLike(post)}
                      >
                        <Heart size={13} fill={post.liked_by_me ? '#fff' : 'none'} />
                        <span>{post.like_count || 0}</span>
                      </button>
                    </div>

                    {post.caption && (
                      <p style={{ fontSize: 14, lineHeight: 1.45 }}>{post.caption}</p>
                    )}

                    {/* Owner Moderation Controls */}
                    {isOwner && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn-outline btn-outline-sm"
                          onClick={() => handleTogglePinPost(post)}
                          style={{ flex: 1, fontSize: 12 }}
                        >
                          <Pin size={12} color="var(--red)" />
                          {isPinned ? 'Unpin' : 'Pin Welcome'}
                        </button>
                        <button
                          type="button"
                          className="btn-outline btn-outline-sm"
                          onClick={() => handleDeletePost(post.id)}
                          style={{ fontSize: 12, color: '#b91c1c' }}
                          title="Remove post from community"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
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
              );
            })}
          </div>
        )}
      </section>

      {/* Create Community Modal (1 per account) */}
      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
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

            <form
              onSubmit={handleCreateCommunity}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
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
                  <option value="Fitness & Coffee">Fitness &amp; Coffee</option>
                  <option value="Food & Music">Food &amp; Music</option>
                  <option value="Arts & Books">Arts &amp; Books</option>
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
                <div style={{ color: '#b91c1c', fontSize: 13, fontWeight: 600 }}>
                  {createError}
                </div>
              )}

              <button type="submit" className="btn-red" disabled={creating}>
                {creating ? 'Creating...' : 'Create Community'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Owner Edit Community Modal */}
      {editingComm && (
        <div className="modal-backdrop" onClick={() => setEditingComm(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <h2 style={{ fontSize: 18, fontWeight: 800 }}>Edit Your Community</h2>
              <button
                type="button"
                className="btn-outline btn-outline-sm"
                onClick={() => setEditingComm(null)}
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleSaveCommunityEdit}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div>
                <label className="label">Cover Photo</label>
                <input
                  className="input"
                  type="file"
                  accept="image/*"
                  onChange={(e) => setEditCoverFile(e.target.files?.[0] || null)}
                />
              </div>
              <div>
                <label className="label">Community Name</label>
                <input
                  className="input"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="label">Category</label>
                <select
                  className="input"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                >
                  <option value="Neighborhood">Neighborhood</option>
                  <option value="Photography">Photography</option>
                  <option value="Fitness & Coffee">Fitness &amp; Coffee</option>
                  <option value="Food & Music">Food &amp; Music</option>
                  <option value="Arts & Books">Arts &amp; Books</option>
                </select>
              </div>
              <div>
                <label className="label">Description</label>
                <textarea
                  className="input"
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                />
              </div>
              <button type="submit" className="btn-red" disabled={savingEdit}>
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Host Event Modal */}
      {showHostEvent && (
        <div className="modal-backdrop" onClick={() => setShowHostEvent(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 800 }}>Host a Community Event</h2>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Invite local members to meet up in person
                </p>
              </div>
              <button
                type="button"
                className="btn-outline btn-outline-sm"
                onClick={() => setShowHostEvent(false)}
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleHostEvent}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div>
                <label className="label">Community</label>
                <select
                  className="input"
                  value={eventCommId}
                  onChange={(e) => setEventCommId(e.target.value)}
                  required
                >
                  {joinedCommunities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Event Title</label>
                <input
                  className="input"
                  type="text"
                  placeholder="Saturday Morning Photo Walk"
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="label">Date &amp; Time</label>
                <input
                  className="input"
                  type="datetime-local"
                  value={eventStartsAt}
                  onChange={(e) => setEventStartsAt(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="label">Meeting Spot</label>
                <input
                  className="input"
                  type="text"
                  placeholder="Corner Cafe, Bandra West"
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Details</label>
                <textarea
                  className="input"
                  rows={2}
                  placeholder="What should people bring or expect?"
                  value={eventDesc}
                  onChange={(e) => setEventDesc(e.target.value)}
                />
              </div>
              <button type="submit" className="btn-red" disabled={creatingEvent}>
                {creatingEvent ? 'Creating...' : 'Publish Event'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
