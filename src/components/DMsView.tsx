'use client';

import { useEffect, useRef, useState } from 'react';
import { DMMessage, Profile } from '@/lib/types';
import { formatRelativeTime } from '@/lib/geo';
import { Send, ArrowLeft, MessageSquare } from 'lucide-react';

interface DMsViewProps {
  currentUser: Profile;
  profiles: Profile[];
  messages: DMMessage[];
  activePartnerId: string | null;
  onSelectPartner: (id: string | null) => void;
  onSendDM: (recipientId: string, content: string) => Promise<void>;
}

export default function DMsView({
  currentUser,
  profiles,
  messages,
  activePartnerId,
  onSelectPartner,
  onSendDM,
}: DMsViewProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const profileMap = new Map(profiles.map((p) => [p.id, p]));

  // Build conversation partner list (anyone with existing messages, plus selected partner)
  const partnerMap = new Map<string, { partner: Profile; lastMessage?: DMMessage }>();

  for (const msg of messages) {
    const partnerId = msg.sender_id === currentUser.id ? msg.recipient_id : msg.sender_id;
    const partner = profileMap.get(partnerId);
    if (!partner) continue;
    const existing = partnerMap.get(partnerId);
    if (
      !existing ||
      !existing.lastMessage ||
      new Date(msg.created_at).getTime() > new Date(existing.lastMessage.created_at).getTime()
    ) {
      partnerMap.set(partnerId, { partner, lastMessage: msg });
    }
  }

  if (activePartnerId && !partnerMap.has(activePartnerId)) {
    const p = profileMap.get(activePartnerId);
    if (p) partnerMap.set(activePartnerId, { partner: p });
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

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <h1 className="section-title">Direct Messages</h1>
        <p className="section-sub">
          Photo comments and private chats with nearby friends
        </p>
      </div>

      <div className="dm-shell">
        {/* Conversation List */}
        <div className={`dm-list ${activePartner ? 'hide-mobile' : ''}`}>
          {threads.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              No messages yet. Comment on a photo in the Reel or message a friend from Nearby!
            </div>
          ) : (
            threads.map(({ partner, lastMessage }) => (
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
                    `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(partner.display_name)}`
                  }
                  alt={partner.display_name}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{partner.display_name}</span>
                    {lastMessage && (
                      <span style={{ fontSize: 11, color: 'var(--text-light)' }}>
                        {formatRelativeTime(lastMessage.created_at)}
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--text-muted)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      marginTop: 2,
                    }}
                  >
                    {lastMessage
                      ? lastMessage.post_id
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
                Comments on your photos appear here automatically as DMs.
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
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{activePartner.display_name}</div>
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
                      <div>{msg.content}</div>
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
                  gap: 8,
                }}
              >
                <input
                  id="dm-message-input"
                  className="input"
                  type="text"
                  placeholder={`Message ${activePartner.display_name}...`}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  required
                />
                <button
                  id="dm-send-btn"
                  type="submit"
                  className="btn-red"
                  disabled={sending}
                >
                  <Send size={15} />
                  Send
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
