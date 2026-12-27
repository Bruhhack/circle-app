'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Profile, Story } from '@/lib/types';
import { formatTimeLeft } from '@/lib/geo';
import { Plus, X, Send, Clock } from 'lucide-react';

interface StoriesBarProps {
  currentUser: Profile;
  stories: Story[];
  friendIds: Set<string>;
  onRefresh: () => Promise<void>;
  onSendDM: (recipientId: string, content: string) => Promise<void>;
}

export default function StoriesBar({
  currentUser,
  stories,
  friendIds,
  onRefresh,
  onSendDM,
}: StoriesBarProps) {
  const supabase = createClient();
  const [activeStory, setActiveStory] = useState<Story | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replySent, setReplySent] = useState(false);

  const [showUpload, setShowUpload] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Only show 24h stories from friends + self
  const visibleStories = stories.filter(
    (s) => s.author_id === currentUser.id || friendIds.has(s.author_id)
  );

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

  async function handleStoryReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeStory || !replyText.trim() || activeStory.author_id === currentUser.id) return;
    await onSendDM(activeStory.author_id, `Replied to your 24h story: "${replyText.trim()}"`);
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
                `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(currentUser.display_name)}`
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

        {visibleStories.map((story) => (
          <button
            key={story.id}
            type="button"
            className="story-pill"
            onClick={() => {
              setActiveStory(story);
              setReplySent(false);
            }}
          >
            <div className="story-ring">
              <img
                className="story-avatar"
                src={
                  story.author?.avatar_url ||
                  `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                    story.author?.display_name || 'Friend'
                  )}`
                }
                alt={story.author?.display_name || 'Story'}
              />
            </div>
            <span className="story-name">
              {story.author_id === currentUser.id ? 'You' : story.author?.display_name}
            </span>
            <span className="story-time">{formatTimeLeft(story.expires_at)}</span>
          </button>
        ))}

        {visibleStories.length === 0 && (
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

      {/* Story Viewer Modal */}
      {activeStory && (
        <div className="story-viewer-backdrop" onClick={() => setActiveStory(null)}>
          <div className="story-viewer-card" onClick={(e) => e.stopPropagation()}>
            {/* Progress bar */}
            <div
              style={{
                position: 'absolute',
                top: 10,
                left: 12,
                right: 12,
                height: 3,
                background: 'rgba(255,255,255,0.35)',
                borderRadius: 999,
                zIndex: 5,
                overflow: 'hidden',
              }}
            >
              <div style={{ width: '100%', height: '100%', background: 'var(--red)' }} />
            </div>

            {/* Header */}
            <div
              style={{
                position: 'absolute',
                top: 22,
                left: 14,
                right: 14,
                zIndex: 5,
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
                    activeStory.author?.avatar_url ||
                    `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                      activeStory.author?.display_name || 'U'
                    )}`
                  }
                  alt=""
                  style={{ borderColor: '#ffffff' }}
                />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14, textShadow: '0 1px 4px rgba(0,0,0,0.6)' }}>
                    {activeStory.author?.display_name}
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
                    {formatTimeLeft(activeStory.expires_at)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn-icon"
                onClick={() => setActiveStory(null)}
                aria-label="Close story"
                style={{ width: 34, height: 34 }}
              >
                <X size={18} />
              </button>
            </div>

            <img className="story-viewer-img" src={activeStory.media_url} alt={activeStory.caption} />

            {/* Bottom Caption + Quick DM Reply */}
            <div
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                padding: '28px 14px 14px',
                background: 'linear-gradient(transparent, rgba(0,0,0,0.8))',
                color: '#ffffff',
              }}
            >
              {activeStory.caption && (
                <p style={{ fontSize: 14, marginBottom: 10, lineHeight: 1.4 }}>{activeStory.caption}</p>
              )}
              {activeStory.author_id !== currentUser.id && (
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
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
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

            <form onSubmit={handleCreateStory} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
                <div style={{ color: '#b91c1c', fontSize: 13, fontWeight: 600 }}>{uploadError}</div>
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
