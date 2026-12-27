'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Profile, Story } from '@/lib/types';
import { formatTimeLeft } from '@/lib/geo';
import { Plus, X, Send, Clock, Eye, ChevronLeft, ChevronRight } from 'lucide-react';

interface StoriesBarProps {
  currentUser: Profile;
  stories: Story[];
  friendIds: Set<string>;
  onRefresh: () => Promise<void>;
  onSendDM: (recipientId: string, content: string) => Promise<void>;
  onRecordStoryView: (storyId: string) => Promise<void>;
}

interface StoryGroup {
  authorId: string;
  author: Profile | undefined;
  slides: Story[];
  hasUnviewed: boolean;
}

export default function StoriesBar({
  currentUser,
  stories,
  friendIds,
  onRefresh,
  onSendDM,
  onRecordStoryView,
}: StoriesBarProps) {
  const supabase = createClient();
  const [activeGroup, setActiveGroup] = useState<StoryGroup | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [showViewers, setShowViewers] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [replySent, setReplySent] = useState(false);

  const [showUpload, setShowUpload] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const visibleStories = stories.filter(
    (s) => s.author_id === currentUser.id || friendIds.has(s.author_id)
  );

  // Group stories by author for multi-slide playback
  const groupMap = new Map<string, StoryGroup>();
  visibleStories.forEach((s) => {
    const existing = groupMap.get(s.author_id);
    if (!existing) {
      groupMap.set(s.author_id, {
        authorId: s.author_id,
        author: s.author,
        slides: [s],
        hasUnviewed: !s.viewed_by_me && s.author_id !== currentUser.id,
      });
    } else {
      existing.slides.push(s);
      if (!s.viewed_by_me && s.author_id !== currentUser.id) {
        existing.hasUnviewed = true;
      }
    }
  });

  // Sort slides chronologically within each group
  const groups = Array.from(groupMap.values()).map((g) => ({
    ...g,
    slides: g.slides.sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    ),
  }));

  function openGroup(group: StoryGroup) {
    setActiveGroup(group);
    setSlideIndex(0);
    setShowViewers(false);
    setReplySent(false);
    if (group.slides[0]) {
      onRecordStoryView(group.slides[0].id);
    }
  }

  function goToSlide(nextIdx: number) {
    if (!activeGroup) return;
    if (nextIdx < 0) return;
    if (nextIdx >= activeGroup.slides.length) {
      setActiveGroup(null);
      return;
    }
    setSlideIndex(nextIdx);
    setShowViewers(false);
    onRecordStoryView(activeGroup.slides[nextIdx].id);
  }

  async function handleCreateStory(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setUploadError('Please select a photo for your 24h story.');
      return;
    }
    setUploading(true);
    setUploadError(null);

    try {
      const ext = file.name.split('.').pop() || 'jpg';
      const path = `${currentUser.id}/stories/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('media')
        .upload(path, file, { upsert: true });
      if (upErr) throw upErr;

      const { data: urlData } = supabase.storage.from('media').getPublicUrl(path);
      const { error: insErr } = await supabase.from('stories').insert({
        author_id: currentUser.id,
        media_url: urlData.publicUrl,
        caption: caption.trim(),
      });
      if (insErr) throw insErr;

      setFile(null);
      setCaption('');
      setShowUpload(false);
      await onRefresh();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to post story');
    } finally {
      setUploading(false);
    }
  }

  const currentSlide = activeGroup ? activeGroup.slides[slideIndex] : null;

  async function handleStoryReply(e: React.FormEvent) {
    e.preventDefault();
    if (!currentSlide || !replyText.trim() || currentSlide.author_id === currentUser.id) return;
    await onSendDM(currentSlide.author_id, `Replied to your 24h story: "${replyText.trim()}"`);
    setReplyText('');
    setReplySent(true);
    setTimeout(() => setReplySent(false), 2000);
  }

  return (
    <>
      <div className="stories-bar" aria-label="24-hour disappearing stories">
        <button
          id="add-story-btn"
          type="button"
          className="story-pill"
          onClick={() => setShowUpload(true)}
        >
          <div className="story-ring add-ring">
            <img
              className="story-avatar"
              src={
                currentUser.avatar_url ||
                `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                  currentUser.display_name
                )}`
              }
              alt="Your story"
            />
            <span className="story-plus-badge">
              <Plus size={13} strokeWidth={3} />
            </span>
          </div>
          <span className="story-name">Your Story</span>
          <span className="story-time">24h</span>
        </button>

        {groups.map((group) => {
          const latest = group.slides[group.slides.length - 1];
          return (
            <button
              key={group.authorId}
              type="button"
              className="story-pill"
              onClick={() => openGroup(group)}
            >
              <div
                className="story-ring"
                style={{
                  borderColor: group.hasUnviewed ? 'var(--red)' : 'var(--border-strong)',
                }}
              >
                <img
                  className="story-avatar"
                  src={
                    group.author?.avatar_url ||
                    `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                      group.author?.display_name || 'Friend'
                    )}`
                  }
                  alt={group.author?.display_name || 'Story'}
                />
              </div>
              <span className="story-name">
                {group.authorId === currentUser.id ? 'You' : group.author?.display_name}
              </span>
              <span className="story-time">
                {group.slides.length > 1
                  ? `${group.slides.length} slides · ${formatTimeLeft(latest.expires_at)}`
                  : formatTimeLeft(latest.expires_at)}
              </span>
            </button>
          );
        })}

        {groups.length === 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              fontSize: 13,
              color: 'var(--text-muted)',
              padding: '18px 8px',
            }}
          >
            Add nearby friends to see their 24-hour disappearing stories here.
          </div>
        )}
      </div>

      {/* Multi-Slide Story Viewer Modal */}
      {activeGroup && currentSlide && (
        <div className="story-viewer-backdrop" onClick={() => setActiveGroup(null)}>
          <div className="story-viewer-card" onClick={(e) => e.stopPropagation()}>
            {/* Segmented Progress Bars */}
            <div
              style={{
                position: 'absolute',
                top: 10,
                left: 12,
                right: 12,
                display: 'flex',
                gap: 4,
                zIndex: 6,
              }}
            >
              {activeGroup.slides.map((s, idx) => (
                <div
                  key={s.id}
                  style={{
                    flex: 1,
                    height: 3,
                    borderRadius: 999,
                    background:
                      idx <= slideIndex ? 'var(--red)' : 'rgba(255,255,255,0.35)',
                  }}
                />
              ))}
            </div>

            {/* Header */}
            <div
              style={{
                position: 'absolute',
                top: 22,
                left: 14,
                right: 14,
                zIndex: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                color: '#ffffff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <img
                  className="avatar"
                  src={
                    activeGroup.author?.avatar_url ||
                    `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                      activeGroup.author?.display_name || 'U'
                    )}`
                  }
                  alt=""
                  style={{ borderColor: '#ffffff' }}
                />
                <div>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: 14,
                      textShadow: '0 1px 4px rgba(0,0,0,0.6)',
                    }}
                  >
                    {activeGroup.author?.display_name}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      opacity: 0.9,
                      textShadow: '0 1px 4px rgba(0,0,0,0.6)',
                    }}
                  >
                    <Clock size={11} />
                    {formatTimeLeft(currentSlide.expires_at)} · {slideIndex + 1}/
                    {activeGroup.slides.length}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn-icon"
                onClick={() => setActiveGroup(null)}
                aria-label="Close story"
                style={{ width: 34, height: 34 }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Tap Left / Tap Right Zones */}
            <button
              type="button"
              aria-label="Previous slide"
              onClick={() => goToSlide(slideIndex - 1)}
              style={{
                position: 'absolute',
                top: 70,
                bottom: 90,
                left: 0,
                width: '35%',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                zIndex: 4,
                display: 'flex',
                alignItems: 'center',
                paddingLeft: 8,
                color: 'rgba(255,255,255,0.7)',
              }}
            >
              {slideIndex > 0 && <ChevronLeft size={24} />}
            </button>

            <button
              type="button"
              aria-label="Next slide"
              onClick={() => goToSlide(slideIndex + 1)}
              style={{
                position: 'absolute',
                top: 70,
                bottom: 90,
                right: 0,
                width: '35%',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                zIndex: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                paddingRight: 8,
                color: 'rgba(255,255,255,0.7)',
              }}
            >
              <ChevronRight size={24} />
            </button>

            <img
              className="story-viewer-img"
              src={currentSlide.media_url}
              alt={currentSlide.caption}
            />

            {/* Bottom Caption + Views or DM Reply */}
            <div
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                zIndex: 6,
                padding: '28px 14px 14px',
                background: 'linear-gradient(transparent, rgba(0,0,0,0.85))',
                color: '#ffffff',
              }}
            >
              {currentSlide.caption && (
                <p style={{ fontSize: 14, marginBottom: 10, lineHeight: 1.4 }}>
                  {currentSlide.caption}
                </p>
              )}

              {currentSlide.author_id === currentUser.id ? (
                <div>
                  <button
                    type="button"
                    className="btn-red btn-red-sm"
                    onClick={() => setShowViewers((v) => !v)}
                  >
                    <Eye size={14} />
                    <span>Seen by {currentSlide.view_count || 0}</span>
                  </button>

                  {showViewers && (
                    <div
                      style={{
                        marginTop: 8,
                        background: '#ffffff',
                        color: 'var(--text)',
                        borderRadius: 12,
                        padding: 10,
                        maxHeight: 140,
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      {(currentSlide.viewers || []).length === 0 ? (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          No views yet.
                        </span>
                      ) : (
                        (currentSlide.viewers || []).map((v) => (
                          <div
                            key={v.id}
                            style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}
                          >
                            <img
                              className="avatar"
                              style={{ width: 24, height: 24 }}
                              src={
                                v.avatar_url ||
                                `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                                  v.display_name
                                )}`
                              }
                              alt=""
                            />
                            <span style={{ fontWeight: 600 }}>{v.display_name}</span>
                            <span style={{ color: 'var(--text-light)', fontSize: 12 }}>
                              @{v.username}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleStoryReply} style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input"
                    type="text"
                    placeholder={replySent ? 'Sent to DM!' : 'Reply directly to DM...'}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    style={{ borderRadius: 999 }}
                  />
                  <button type="submit" className="btn-icon" aria-label="Send reply">
                    <Send size={16} />
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Upload 24h Story Modal */}
      {showUpload && (
        <div className="modal-backdrop" onClick={() => setShowUpload(false)}>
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
                <h2 style={{ fontSize: 18, fontWeight: 800 }}>Post 24h Story</h2>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Disappears automatically after 24 hours. Visible to friends.
                </p>
              </div>
              <button
                type="button"
                className="btn-outline btn-outline-sm"
                onClick={() => setShowUpload(false)}
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleCreateStory}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div>
                <label className="label" htmlFor="story-file-input">
                  Photo
                </label>
                <input
                  id="story-file-input"
                  className="input"
                  type="file"
                  accept="image/*"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  required
                />
              </div>

              <div>
                <label className="label" htmlFor="story-caption-input">
                  Caption (optional)
                </label>
                <input
                  id="story-caption-input"
                  className="input"
                  type="text"
                  placeholder="What's happening nearby?"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                />
              </div>

              {uploadError && (
                <div style={{ color: '#b91c1c', fontSize: 13, fontWeight: 600 }}>
                  {uploadError}
                </div>
              )}

              <button type="submit" className="btn-red" disabled={uploading}>
                {uploading ? 'Uploading...' : 'Share 24h Story'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
