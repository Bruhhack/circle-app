'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { DMMessage, Profile } from '@/lib/types';
import { formatRelativeTime } from '@/lib/geo';
import { Send, ArrowLeft, MessageSquare, Image as ImageIcon, Mic, Square } from 'lucide-react';

interface DMsViewProps {
  currentUser: Profile;
  profiles: Profile[];
  messages: DMMessage[];
  activePartnerId: string | null;
  onSelectPartner: (id: string | null) => void;
  onSendDM: (
    recipientId: string,
    content: string,
    postId?: string | null,
    mediaUrl?: string | null,
    mediaType?: 'image' | 'audio' | null
  ) => Promise<void>;
  onMarkThreadRead: (partnerId: string) => Promise<void>;
}

export default function DMsView({
  currentUser,
  profiles,
  messages,
  activePartnerId,
  onSelectPartner,
  onSendDM,
  onMarkThreadRead,
}: DMsViewProps) {
  const supabase = createClient();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const profileMap = new Map(profiles.map((p) => [p.id, p]));

  const partnerMap = new Map<
    string,
    { partner: Profile; lastMessage?: DMMessage; unreadCount: number }
  >();

  for (const msg of messages) {
    const partnerId = msg.sender_id === currentUser.id ? msg.recipient_id : msg.sender_id;
    const partner = profileMap.get(partnerId);
    if (!partner) continue;

    const isUnread = !msg.is_read && msg.recipient_id === currentUser.id;
    const existing = partnerMap.get(partnerId);
    if (!existing) {
      partnerMap.set(partnerId, {
        partner,
        lastMessage: msg,
        unreadCount: isUnread ? 1 : 0,
      });
    } else {
      if (isUnread) existing.unreadCount += 1;
      if (
        !existing.lastMessage ||
        new Date(msg.created_at).getTime() >
          new Date(existing.lastMessage.created_at).getTime()
      ) {
        existing.lastMessage = msg;
      }
    }
  }

  if (activePartnerId && !partnerMap.has(activePartnerId)) {
    const p = profileMap.get(activePartnerId);
    if (p) partnerMap.set(activePartnerId, { partner: p, unreadCount: 0 });
  }

  const threads = Array.from(partnerMap.values()).sort((a, b) => {
    const ta = a.lastMessage ? new Date(a.lastMessage.created_at).getTime() : Date.now();
    const tb = b.lastMessage ? new Date(b.lastMessage.created_at).getTime() : Date.now();
    return tb - ta;
  });

  const activePartner = activePartnerId ? profileMap.get(activePartnerId) || null : null;
  const activeMessages = activePartnerId
    ? messages
        .filter(
          (m) =>
            (m.sender_id === currentUser.id && m.recipient_id === activePartnerId) ||
            (m.sender_id === activePartnerId && m.recipient_id === currentUser.id)
        )
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    : [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, activePartnerId]);

  useEffect(() => {
    if (!activePartnerId) return;
    const hasUnread = messages.some(
      (m) =>
        m.sender_id === activePartnerId &&
        m.recipient_id === currentUser.id &&
        !m.is_read
    );
    if (hasUnread) {
      onMarkThreadRead(activePartnerId);
    }
  }, [activePartnerId, messages, currentUser.id, onMarkThreadRead]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!activePartnerId || !draft.trim()) return;
    setSending(true);
    try {
      await onSendDM(activePartnerId, draft.trim());
      setDraft('');
    } finally {
      setSending(false);
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activePartnerId) return;
    setSending(true);
    try {
      const ext = file.name.split('.').pop() || 'jpg';
      const path = `${currentUser.id}/dms/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('media')
        .upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: urlData } = supabase.storage.from('media').getPublicUrl(path);
      await onSendDM(activePartnerId, 'Sent a photo', null, urlData.publicUrl, 'image');
    } finally {
      setSending(false);
      e.target.value = '';
    }
  }

  async function toggleVoiceRecording() {
    if (!activePartnerId) return;

    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size === 0) return;
        setSending(true);
        try {
          const path = `${currentUser.id}/dms/voice-${Date.now()}.webm`;
          const { error: upErr } = await supabase.storage
            .from('media')
            .upload(path, blob, { upsert: true });
          if (!upErr) {
            const { data: urlData } = supabase.storage.from('media').getPublicUrl(path);
            await onSendDM(activePartnerId, 'Voice note', null, urlData.publicUrl, 'audio');
          }
        } finally {
          setSending(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      alert('Microphone permission is required to send voice notes.');
    }
  }

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <h1 className="section-title">Direct Messages</h1>
        <p className="section-sub">
          Photo comments, voice notes, and private chats with nearby friends
        </p>
      </div>

      <div className="dm-shell">
        {/* Conversation List */}
        <div className={`dm-list ${activePartner ? 'hide-mobile' : ''}`}>
          {threads.length === 0 ? (
            <div
              style={{
                padding: 24,
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: 13,
              }}
            >
              No messages yet. Comment on a photo in the Reel or message a friend from Nearby!
            </div>
          ) : (
            threads.map(({ partner, lastMessage, unreadCount }) => (
              <button
                key={partner.id}
                type="button"
                className={`dm-thread-item ${activePartnerId === partner.id ? 'active' : ''}`}
                onClick={() => onSelectPartner(partner.id)}
              >
                <img
                  className="avatar"
                  src={
                    partner.avatar_url ||
                    `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                      partner.display_name
                    )}`
                  }
                  alt={partner.display_name}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{partner.display_name}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {unreadCount > 0 && (
                        <span
                          style={{
                            background: 'var(--red)',
                            color: '#ffffff',
                            fontSize: 11,
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: 999,
                          }}
                        >
                          {unreadCount}
                        </span>
                      )}
                      {lastMessage && (
                        <span style={{ fontSize: 11, color: 'var(--text-light)' }}>
                          {formatRelativeTime(lastMessage.created_at)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: unreadCount > 0 ? 'var(--text)' : 'var(--text-muted)',
                      fontWeight: unreadCount > 0 ? 700 : 400,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      marginTop: 2,
                    }}
                  >
                    {lastMessage
                      ? lastMessage.media_type === 'audio'
                        ? '🎤 Voice note'
                        : lastMessage.media_type === 'image'
                        ? '📷 Photo'
                        : lastMessage.post_id
                        ? `📸 ${lastMessage.content}`
                        : lastMessage.content
                      : `Start chatting with @${partner.username}`}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Active Chat Thread */}
        <div className={`dm-thread ${!activePartner ? 'hide-mobile' : ''}`}>
          {!activePartner ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                padding: 24,
                gap: 10,
              }}
            >
              <MessageSquare size={32} color="var(--red)" />
              <p style={{ fontWeight: 700, color: 'var(--text)' }}>Select a conversation</p>
              <p style={{ fontSize: 13 }}>
                Comments on your photos, voice notes, and photo replies appear here.
              </p>
            </div>
          ) : (
            <>
              <div
                style={{
                  padding: '12px 16px',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <button
                  type="button"
                  className="btn-outline btn-outline-sm"
                  onClick={() => onSelectPartner(null)}
                  style={{ padding: '6px 10px' }}
                >
                  <ArrowLeft size={15} />
                </button>
                <img
                  className="avatar"
                  style={{ width: 36, height: 36 }}
                  src={
                    activePartner.avatar_url ||
                    `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
                      activePartner.display_name
                    )}`
                  }
                  alt={activePartner.display_name}
                />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {activePartner.display_name}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    @{activePartner.username}
                  </div>
                </div>
              </div>

              <div className="dm-messages-scroll">
                {activeMessages.map((msg) => {
                  const mine = msg.sender_id === currentUser.id;
                  return (
                    <div key={msg.id} className={`dm-bubble ${mine ? 'mine' : 'theirs'}`}>
                      {msg.post && (
                        <div className="dm-post-ref">
                          <img src={msg.post.image_url} alt="" />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--red)' }}>
                              Commented on photo
                            </div>
                            <div
                              style={{
                                fontSize: 12,
                                color: 'var(--text-muted)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {msg.post.caption || 'Local Reel photo'}
                            </div>
                          </div>
                        </div>
                      )}

                      {msg.media_url && msg.media_type === 'image' && (
                        <img
                          src={msg.media_url}
                          alt="DM attachment"
                          style={{
                            width: '100%',
                            maxWidth: 240,
                            borderRadius: 10,
                            marginBottom: 6,
                            display: 'block',
                          }}
                        />
                      )}

                      {msg.media_url && msg.media_type === 'audio' && (
                        <audio
                          controls
                          src={msg.media_url}
                          style={{ maxWidth: 230, height: 36, marginBottom: 4 }}
                        />
                      )}

                      {msg.media_type !== 'image' && msg.media_type !== 'audio' && (
                        <div>{msg.content}</div>
                      )}
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <form
                onSubmit={handleSend}
                style={{
                  padding: 12,
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <label
                  htmlFor="dm-photo-upload"
                  className="btn-outline btn-outline-sm"
                  style={{ cursor: 'pointer', padding: '8px 10px' }}
                  title="Send a photo"
                >
                  <ImageIcon size={16} />
                  <input
                    id="dm-photo-upload"
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    style={{ display: 'none' }}
                  />
                </label>

                <button
                  type="button"
                  className={recording ? 'btn-red btn-red-sm' : 'btn-outline btn-outline-sm'}
                  onClick={toggleVoiceRecording}
                  style={{ padding: '8px 10px' }}
                  title={recording ? 'Stop recording' : 'Record voice note'}
                >
                  {recording ? <Square size={15} /> : <Mic size={16} />}
                </button>

                <input
                  id="dm-message-input"
                  className="input"
                  type="text"
                  placeholder={
                    recording ? 'Recording voice note...' : `Message ${activePartner.display_name}...`
                  }
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={recording}
                  required
                />
                <button
                  id="dm-send-btn"
                  type="submit"
                  className="btn-red"
                  disabled={sending || recording}
                >
                  <Send size={15} />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
