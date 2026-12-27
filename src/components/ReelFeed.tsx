'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Community, Post, PostComment, Profile } from '@/lib/types';
import { formatDistance, formatRelativeTime } from '@/lib/geo';
import {
  Heart,
  MessageCircle,
  MapPin,
  Plus,
  Send,
  UserPlus,
  Check,
  X,
  Users,
  Video,
} from 'lucide-react';

interface ReelFeedProps {
  currentUser: Profile;
  posts: Post[];
  friendIds: Set<string>;
  joinedCommunities: Community[];
  radiusKm: number | null;
  onChangeRadius: (km: number | null) => void;
  onToggleLike: (post: Post) => Promise<void>;
  onAddFriend: (targetUserId: string) => Promise<void>;
  onCommentToDM: (post: Post, content: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpenDM: (userId: string) => void;
}

const RADIUS_OPTIONS: { label: string; value: number | null }[] = [
  { label: '1 km', value: 1 },
  { label: '5 km', value: 5 },
  { label: '15 km', value: 15 },
  { label: 'All', value: null },
];

export default function ReelFeed({
  currentUser,
  posts,
  friendIds,
  joinedCommunities,
  radiusKm,
  onChangeRadius,
  onToggleLike,
  onAddFriend,
  onCommentToDM,
  onRefresh,
  onOpenDM,
}: ReelFeedProps) {
  const supabase = createClient();
  const [commentPost, setCommentPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);
  const [dmToast, setDmToast] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [communityId, setCommunityId] = useState<string>('');
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  const filteredPosts = posts.filter((p) => {
    if (radiusKm === null) return true;
    if (p.author_id === currentUser.id) return true;
    if (p.distance_km === null || p.distance_km === undefined) return false;
    return p.distance_km <= radiusKm;
  });

  async function openComments(post: Post) {
    setCommentPost(post);
    setLoadingComments(true);
    const { data } = await supabase
      .from('post_comments')
      .select('*, author:profiles!post_comments_author_id_fkey(*)')
      .eq('post_id', post.id)
      .order('created_at', { ascending: true });
    setComments((data as PostComment[]) || []);
    setLoadingComments(false);
  }

  async function handleSubmitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentPost || !commentText.trim()) return;
    setSendingComment(true);
    try {
      await onCommentToDM(commentPost, commentText.trim());
      setCommentText('');
      await openComments(commentPost);
      if (commentPost.author_id !== currentUser.id) {
        setDmToast(`Comment sent directly to @${commentPost.author?.username}'s DMs!`);
        setTimeout(() => setDmToast(null), 3500);
      }
    } finally {
      setSendingComment(false);
    }
  }

  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault();
    if (!mediaFile) {
      setPostError('Please select a photo or short video clip to post.');
      return;
    }
    setPosting(true);
    setPostError(null);

    try {
      const isVideo = mediaFile.type.startsWith('video/');
      const ext = mediaFile.name.split('.').pop() || (isVideo ? 'mp4' : 'jpg');
      const path = `${currentUser.id}/posts/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('media')
        .upload(path, mediaFile, { upsert: true });
      if (upErr) throw upErr;

      const { data: urlData } = supabase.storage.from('media').getPublicUrl(path);
      const { error: insErr } = await supabase.from('posts').insert({
        author_id: currentUser.id,
        community_id: communityId || null,
        image_url: urlData.publicUrl,
        media_type: isVideo ? 'video' : 'image',
        caption: caption.trim(),
        lat: currentUser.lat,
        lng: currentUser.lng,
        location_name: currentUser.location_name || 'Nearby',
      });
      if (insErr) throw insErr;

      setMediaFile(null);
      setCaption('');
      setCommunityId('');
      setShowCreate(false);
      await onRefresh();
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Failed to upload media');
    } finally {
      setPosting(false);
    }
  }

  return (
    <div>
      <div className="reel-header-row">
        <div>
          <h1 className="section-title">Local Reel</h1>
          <p className="section-sub">
            Scroll vertically through photos &amp; clips from the nearest people around you
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 5 }}>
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
            id="create-post-btn"
            type="button"
            className="btn-red"
            onClick={() => setShowCreate(true)}
          >
            <Plus size={16} />
            Post Photo / Video
          </button>
        </div>
      </div>

      {dmToast && (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 14px',
            borderRadius: 12,
            background: 'var(--red-soft)',
            border: '1px solid var(--red-border)',
            color: 'var(--text)',
            fontSize: 13,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{dmToast}</span>
          {commentPost && (
            <button
              type="button"
              className="btn-red btn-red-sm"
              onClick={() => {
                const targetId = commentPost.author_id;
                setCommentPost(null);
                onOpenDM(targetId);
              }}
            >
              Open DM
            </button>
          )}
        </div>
      )}

      {filteredPosts.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 48 }}>
          <p style={{ fontWeight: 700, fontSize: 16 }}>
            No posts within {radiusKm ? `${radiusKm} km` : 'your area'} yet
          </p>
          <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
            Try expanding the distance filter or share the first local photo or video clip.
          </p>
          <div style={{ marginTop: 8 }}>
            <button type="button" className="btn-red" onClick={() => setShowCreate(true)}>
              <Plus size={16} />
              Post to Reel
            </button>
          </div>
        </div>
      ) : (
        <div className="reel-viewport" role="region" aria-label="Local photo and video reel">
          {filteredPosts.map((post) => {
            const isSelf = post.author_id === currentUser.id;
            const isFriend = friendIds.has(post.author_id);

            return (
              <article key={post.id} className="reel-slide">
                <div className="reel-media-wrap">
                  {post.media_type === 'video' ? (
                    <video
                      className="reel-media"
                      src={post.image_url}
                      controls
                      playsInline
                      loop
                      muted
                      autoPlay
                    />
                  ) : (
                    <img
                      className="reel-media"
                      src={post.image_url}
                      alt={post.caption || 'Local photo post'}
                    />
                  )}
                  <div className="reel-distance-chip">
                    <MapPin size={13} color="var(--red)" />
                    <span>{isSelf ? 'Your post' : formatDistance(post.distance_km)}</span>
                    {post.media_type === 'video' && (
                      <Video size={13} color="var(--red)" style={{ marginLeft: 4 }} />
                    )}
                  </div>
                </div>

                <div className="reel-sidebar">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <img
                          className="avatar"
                          src={
                            post.author?.avatar_url ||
                            `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                              post.author?.display_name || 'U'
                            )}`
                          }
                          alt={post.author?.display_name || 'Author'}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: 14,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {post.author?.display_name}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            @{post.author?.username} · {formatRelativeTime(post.created_at)}
                          </div>
                        </div>
                      </div>

                      {!isSelf && (
                        <button
                          type="button"
                          className={
                            isFriend ? 'btn-outline btn-outline-sm' : 'btn-red btn-red-sm'
                          }
                          onClick={() =>
                            isFriend ? onOpenDM(post.author_id) : onAddFriend(post.author_id)
                          }
                        >
                          {isFriend ? (
                            <>
                              <Check size={13} /> Friends
                            </>
                          ) : (
                            <>
                              <UserPlus size={13} /> Add
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {post.community && (
                      <div>
                        <span className="pill-tag">
                          <Users size={12} color="var(--red)" />
                          {post.community.name}
                        </span>
                      </div>
                    )}

                    {post.caption && (
                      <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--text)' }}>
                        {post.caption}
                      </p>
                    )}

                    {post.location_name && (
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--text-light)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <MapPin size={12} />
                        <span>{post.location_name}</span>
                      </div>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      paddingTop: 14,
                      borderTop: '1px solid var(--border)',
                    }}
                  >
                    <button
                      type="button"
                      className={
                        post.liked_by_me ? 'btn-red btn-red-sm' : 'btn-outline btn-outline-sm'
                      }
                      onClick={() => onToggleLike(post)}
                      style={{ flex: 1 }}
                    >
                      <Heart size={16} fill={post.liked_by_me ? '#ffffff' : 'none'} />
                      <span>{post.like_count || 0}</span>
                    </button>

                    <button
                      type="button"
                      className="btn-red btn-red-sm"
                      onClick={() => openComments(post)}
                      style={{ flex: 1.4 }}
                    >
                      <MessageCircle size={16} />
                      <span>Comment ({post.comment_count || 0})</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Comment -> DM Modal */}
      {commentPost && (
        <div className="modal-backdrop" onClick={() => setCommentPost(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 800 }}>Comments</h2>
                <p style={{ fontSize: 12, color: 'var(--red)', fontWeight: 600 }}>
                  Comments are sent directly to @{commentPost.author?.username}&apos;s DMs
                </p>
              </div>
              <button
                type="button"
                className="btn-outline btn-outline-sm"
                onClick={() => setCommentPost(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                maxHeight: 280,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                marginBottom: 14,
                padding: '8px 0',
              }}
            >
              {loadingComments ? (
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading comments...</p>
              ) : comments.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  No comments yet. Send the first comment — it goes straight to their DMs!
                </p>
              ) : (
                comments.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      display: 'flex',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <img
                      className="avatar"
                      style={{ width: 32, height: 32 }}
                      src={
                        c.author?.avatar_url ||
                        `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                          c.author?.display_name || 'U'
                        )}`
                      }
                      alt=""
                    />
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700 }}>
                        {c.author?.display_name}{' '}
                        <span style={{ fontWeight: 500, color: 'var(--text-light)' }}>
                          {formatRelativeTime(c.created_at)}
                        </span>
                      </div>
                      <div style={{ fontSize: 14, marginTop: 2 }}>{c.content}</div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSubmitComment} style={{ display: 'flex', gap: 8 }}>
              <input
                id="reel-comment-input"
                className="input"
                type="text"
                placeholder="Write a comment (sent to DM)..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                required
              />
              <button
                id="reel-comment-submit"
                type="submit"
                className="btn-red"
                disabled={sendingComment}
              >
                <Send size={15} />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Create Photo/Video Post Modal */}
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
                <h2 style={{ fontSize: 18, fontWeight: 800 }}>Post to Local Reel</h2>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Photo or short video clip shared with {currentUser.location_name || 'your area'}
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
              onSubmit={handleCreatePost}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div>
                <label className="label" htmlFor="post-photo-input">
                  Photo or Video Clip
                </label>
                <input
                  id="post-photo-input"
                  className="input"
                  type="file"
                  accept="image/*,video/*"
                  onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
                  required
                />
              </div>

              <div>
                <label className="label" htmlFor="post-caption-input">
                  Caption
                </label>
                <textarea
                  id="post-caption-input"
                  className="input"
                  rows={3}
                  placeholder="Share what's happening around you..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                />
              </div>

              {joinedCommunities.length > 0 && (
                <div>
                  <label className="label" htmlFor="post-community-select">
                    Community (optional)
                  </label>
                  <select
                    id="post-community-select"
                    className="input"
                    value={communityId}
                    onChange={(e) => setCommunityId(e.target.value)}
                  >
                    <option value="">General Local Reel</option>
                    {joinedCommunities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {postError && (
                <div style={{ color: '#b91c1c', fontSize: 13, fontWeight: 600 }}>
                  {postError}
                </div>
              )}

              <button type="submit" className="btn-red" disabled={posting}>
                {posting ? 'Uploading...' : 'Publish to Reel'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
